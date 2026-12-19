"""Fetch and extract readable text from a public web page for Presenter source drafts.

SSRF hardening: only http/https, no embedded credentials, hostnames must resolve exclusively to
globally routable addresses (private/loopback/link-local/multicast are refused), redirects are
followed manually up to three hops with the same checks, bodies are capped, only HTML/plain text
is accepted, and ``AVATAR_EGRESS_ALLOWLIST`` is honoured with a metadata-only egress receipt.
"""

from __future__ import annotations

import ipaddress
import re
import socket
from collections.abc import Callable
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

import httpx

from avatar.config import Settings
from avatar.services.egress import egress_allowed, record_egress, url_host

MAX_SOURCE_BYTES = 1_500_000
MAX_TEXT_CHARS = 6000
MAX_REDIRECTS = 3
ALLOWED_CONTENT_TYPES = {"text/html", "application/xhtml+xml", "text/plain"}
REDIRECT_STATUSES = {301, 302, 303, 307, 308}
USER_AGENT = "AvatarPresenterSource/0.1 (+self-hosted; source import)"


class WebExtractError(RuntimeError):
    """User-safe error while fetching or extracting a source page."""


def _default_resolver(host: str) -> list[str]:
    infos = socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)
    addresses: list[str] = []
    for info in infos:
        address = info[4][0]
        if isinstance(address, str) and address not in addresses:
            addresses.append(address)
    return addresses


def validate_public_url(
    url: str,
    settings: Settings,
    resolver: Callable[[str], list[str]] = _default_resolver,
) -> str:
    """Validate scheme/credentials/DNS/egress; returns the cleaned URL or raises WebExtractError."""
    cleaned = url.strip()
    try:
        parsed = urlsplit(cleaned)
    except ValueError as exc:
        raise WebExtractError("That source URL is not valid") from exc
    if parsed.scheme.lower() not in {"http", "https"}:
        raise WebExtractError("Only http and https source URLs are supported")
    if parsed.username or parsed.password:
        raise WebExtractError("Source URLs with embedded credentials are not allowed")
    host = parsed.hostname
    if not host:
        raise WebExtractError("The source URL is missing a host name")
    if not egress_allowed(settings, cleaned):
        raise WebExtractError("Source host is blocked by the outbound egress allowlist")
    try:
        addresses = resolver(host)
    except OSError as exc:
        raise WebExtractError("Could not resolve the source host name") from exc
    if not addresses:
        raise WebExtractError("Could not resolve the source host name")
    for raw in addresses:
        try:
            address = ipaddress.ip_address(raw)
        except ValueError as exc:
            raise WebExtractError("The source host resolved to an invalid address") from exc
        if not address.is_global or address.is_multicast:
            raise WebExtractError("Refusing to fetch private, local or reserved network addresses")
    return cleaned


class _ReadableTextParser(HTMLParser):
    SKIP_TAGS = {
        "script",
        "style",
        "noscript",
        "svg",
        "template",
        "header",
        "footer",
        "nav",
        "aside",
        "form",
        "button",
        "select",
        "textarea",
        "iframe",
        "canvas",
    }
    BLOCK_TAGS = {
        "p",
        "div",
        "section",
        "article",
        "main",
        "li",
        "ul",
        "ol",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "br",
        "tr",
        "table",
        "blockquote",
        "pre",
        "figure",
        "figcaption",
    }

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self._skip_depth = 0
        self._in_title = False
        self.title_parts: list[str] = []
        self.parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: object) -> None:
        name = tag.lower()
        if name == "title":
            self._in_title = True
        elif name in self.SKIP_TAGS:
            self._skip_depth += 1
        if name in self.BLOCK_TAGS:
            self.parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        name = tag.lower()
        if name == "title":
            self._in_title = False
        elif name in self.SKIP_TAGS and self._skip_depth > 0:
            self._skip_depth -= 1
        if name in self.BLOCK_TAGS:
            self.parts.append("\n")

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title_parts.append(data)
            return
        if self._skip_depth == 0:
            self.parts.append(data)


def _normalize_text(raw: str) -> str:
    text = raw.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t\f\v\u00a0]+", " ", text)
    lines = [line.strip() for line in text.split("\n")]
    lines = [line for line in lines if line]
    return "\n".join(lines)


def extract_html_text(html: str) -> tuple[str, str]:
    parser = _ReadableTextParser()
    try:
        parser.feed(html)
        parser.close()
    except Exception:  # noqa: BLE001 - malformed HTML should degrade gracefully
        pass
    title = " ".join(" ".join(parser.title_parts).split())[:200]
    text = _normalize_text("".join(parser.parts))
    return title, text


def fetch_url_text(
    url: str,
    settings: Settings,
    *,
    transport: httpx.BaseTransport | None = None,
    resolver: Callable[[str], list[str]] = _default_resolver,
    timeout: float = 12.0,
) -> tuple[str, str, str]:
    """Return (title, readable_text, host) for a public HTML/plain-text URL."""
    current = url.strip()
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1",
    }
    try:
        with httpx.Client(timeout=timeout, transport=transport, follow_redirects=False) as client:
            for _hop in range(MAX_REDIRECTS + 1):
                current = validate_public_url(current, settings, resolver)
                response = client.get(current, headers=headers)
                if response.status_code in REDIRECT_STATUSES:
                    location = response.headers.get("location")
                    if not location:
                        raise WebExtractError("Source returned a redirect without a location")
                    current = urljoin(current, location)
                    continue
                if response.status_code >= 400:
                    raise WebExtractError(f"Source page returned HTTP {response.status_code}")
                content_type = (
                    (response.headers.get("content-type") or "").split(";")[0].strip().lower()
                )
                if content_type and content_type not in ALLOWED_CONTENT_TYPES:
                    raise WebExtractError(
                        "Unsupported source content type — use a public HTML or plain-text page"
                    )
                declared = response.headers.get("content-length")
                if declared and declared.isdigit() and int(declared) > MAX_SOURCE_BYTES:
                    raise WebExtractError("Source page is larger than 1.5 MB")
                raw_bytes = response.content
                if len(raw_bytes) > MAX_SOURCE_BYTES:
                    raise WebExtractError("Source page is larger than 1.5 MB")
                if not raw_bytes:
                    raise WebExtractError("Source page is empty")
                record_egress(
                    settings,
                    "web_fetch",
                    current,
                    characters=len(raw_bytes),
                    purpose="presenter_source",
                )
                body = response.text
                if (
                    content_type in {"text/html", "application/xhtml+xml"}
                    or "<html" in body[:500].lower()
                ):
                    title, text = extract_html_text(body)
                else:
                    title, text = "", _normalize_text(body)
                if not text:
                    raise WebExtractError("No readable text was found on that page")
                return title, text[:MAX_TEXT_CHARS], url_host(current)
            raise WebExtractError("Source redirected too many times")
    except WebExtractError:
        raise
    except httpx.HTTPError as exc:
        raise WebExtractError(
            f"Could not fetch the source page ({exc.__class__.__name__})"
        ) from exc
