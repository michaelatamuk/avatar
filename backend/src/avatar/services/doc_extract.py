"""Extract readable text from user-supplied PDF and PPTX files for Presenter source drafts.

Pure standard library: PDF text is recovered from ``FlateDecode``/plain content streams by
tokenising text-showing operators (``Tj``/``TJ``/``'``/``"``); PPTX text comes from the slide XML
inside the archive. Image-only/scanned PDFs and encrypted PDFs are rejected with a user-facing
error. Archives are bounded by entry count and total uncompressed size to avoid zip bombs.
"""

from __future__ import annotations

import io
import re
import zipfile
import zlib
from pathlib import PurePath
from xml.etree import ElementTree

MAX_DOC_BYTES = 10 * 1024 * 1024
MAX_DOC_TEXT_CHARS = 6000
MAX_ZIP_ENTRIES = 2000
MAX_ZIP_UNCOMPRESSED_BYTES = 40 * 1024 * 1024
MAX_SLIDES = 80
MAX_PDF_STREAMS = 600
ALLOWED_DOC_EXTENSIONS = {".pdf": "pdf", ".pptx": "pptx"}
DRAWING_NS = "{http://schemas.openxmlformats.org/drawingml/2006/main}"


class DocExtractError(RuntimeError):
    """User-safe error while extracting text from an uploaded document."""


def detect_kind(filename: str, content_type: str = "") -> str:
    suffix = PurePath(filename or "").suffix.lower()
    if suffix in ALLOWED_DOC_EXTENSIONS:
        return ALLOWED_DOC_EXTENSIONS[suffix]
    ctype = (content_type or "").split(";")[0].strip().lower()
    if ctype == "application/pdf":
        return "pdf"
    if "presentationml" in ctype:
        return "pptx"
    raise DocExtractError("Unsupported file type. Upload a PDF or PPTX file.")


def _clean_text(text: str, limit: int = MAX_DOC_TEXT_CHARS) -> str:
    cleaned = text.replace("\x00", " ")
    lines: list[str] = []
    for raw in cleaned.splitlines():
        line = " ".join(raw.split())
        if not line:
            continue
        if not lines or lines[-1] != line:
            lines.append(line)
    return "\n".join(lines)[:limit].strip()


def _read_literal(stream: str, start: int) -> tuple[bytes, int]:
    """Read a PDF literal string starting at '(' with balanced parentheses and escapes."""
    index = start + 1
    depth = 1
    out = bytearray()
    length = len(stream)
    escapes = {"n": 10, "r": 13, "t": 9, "b": 8, "f": 12, "(": 40, ")": 41, "\\": 92}
    while index < length and depth > 0:
        char = stream[index]
        if char == "\\":
            index += 1
            if index >= length:
                break
            esc = stream[index]
            if esc in escapes:
                out.append(escapes[esc])
                index += 1
            elif esc in "\r\n":
                if esc == "\r" and index + 1 < length and stream[index + 1] == "\n":
                    index += 1
                index += 1
            elif esc.isdigit():
                digits = esc
                index += 1
                for _ in range(2):
                    if index < length and stream[index] in "01234567":
                        digits += stream[index]
                        index += 1
                    else:
                        break
                out.append(int(digits, 8) & 0xFF)
            else:
                out.append(ord(esc) & 0xFF)
                index += 1
        elif char == "(":
            depth += 1
            out.append(40)
            index += 1
        elif char == ")":
            depth -= 1
            if depth > 0:
                out.append(41)
            index += 1
        else:
            out.extend(char.encode("latin-1", "replace"))
            index += 1
    return bytes(out), index


def _decode_pdf_string(raw: bytes) -> str:
    if raw.startswith(b"\xfe\xff"):
        text = raw[2:].decode("utf-16-be", "ignore")
    else:
        text = raw.decode("latin-1", "replace")
    return "".join(ch if ch >= " " or ch in "\t" else " " for ch in text)


def _pdf_content_lines(stream: str) -> list[str]:
    """Extract text lines from one decoded PDF content stream in drawing order."""
    lines: list[str] = []
    current: list[str] = []
    pending = ""
    array_parts: list[str] = []
    array_text = ""
    in_array = False

    def flush() -> None:
        nonlocal current
        line = " ".join(" ".join(current).split())
        if line:
            lines.append(line)
        current = []

    index = 0
    length = len(stream)
    while index < length:
        char = stream[index]
        if char in " \t\r\n\f\x00":
            index += 1
            continue
        if char == "%":
            newline = stream.find("\n", index)
            index = length if newline < 0 else newline + 1
            continue
        if char == "(":
            raw, index = _read_literal(stream, index)
            text = _decode_pdf_string(raw)
            if in_array:
                array_parts.append(text)
            else:
                pending += text
            continue
        if char == "<":
            if stream.startswith("<<", index):
                index += 2
                continue
            end = stream.find(">", index + 1)
            if end < 0:
                break
            hexdata = re.sub(r"\s+", "", stream[index + 1 : end])
            if len(hexdata) % 2:
                hexdata += "0"
            try:
                raw = bytes.fromhex(hexdata)
            except ValueError:
                raw = b""
            text = _decode_pdf_string(raw)
            if in_array:
                array_parts.append(text)
            else:
                pending += text
            index = end + 1
            continue
        if char == "[":
            in_array = True
            array_parts = []
            array_text = ""
            index += 1
            continue
        if char == "]":
            if in_array:
                array_text = "".join(array_parts)
                array_parts = []
                in_array = False
            index += 1
            continue
        if char == "/":
            index += 1
            while index < length and stream[index] not in " \t\r\n\f()<>[]{}/%":
                index += 1
            continue
        if char in "+-." or char.isdigit():
            start = index
            index += 1
            while index < length and stream[index] in "+-.0123456789":
                index += 1
            token = stream[start:index]
            if in_array:
                try:
                    if float(token) <= -150:
                        array_parts.append(" ")
                except ValueError:
                    pass
            continue
        if char.isalpha() or char in "'\"*":
            start = index
            index += 1
            while index < length and (stream[index].isalpha() or stream[index] in "'\"*"):
                index += 1
            operator = stream[start:index]
            if operator in {"Tj", "TJ", "'", '"'}:
                if operator in {"'", '"'}:
                    flush()
                if pending:
                    text = pending
                elif operator == "TJ":
                    text = array_text
                else:
                    text = array_text
                if text:
                    current.append(text)
                pending = ""
                array_text = ""
                array_parts = []
            elif operator in {"Td", "TD", "T*", "ET", "Tm"}:
                flush()
            continue
        index += 1
    flush()
    return lines


def _pdf_title(data: bytes) -> str:
    match = re.search(rb"/Title\s*\(", data)
    if not match:
        return ""
    literal_start = match.end() - 1
    raw, _end = _read_literal(data.decode("latin-1", "replace"), literal_start)
    return _clean_text(_decode_pdf_string(raw), limit=200)


def _extract_pdf(
    data: bytes, filename: str, max_chars: int = MAX_DOC_TEXT_CHARS
) -> tuple[str, str, str]:
    if b"%PDF-" not in data[:1024]:
        raise DocExtractError("That PDF file is not valid")
    if re.search(rb"/Encrypt\b", data):
        raise DocExtractError("Encrypted PDFs are not supported. Remove the password first.")
    title = _pdf_title(data) or PurePath(filename or "document.pdf").stem
    lines: list[str] = []
    decoded_count = 0
    for match in re.finditer(rb"stream\r?\n", data):
        if decoded_count >= MAX_PDF_STREAMS:
            break
        start = match.end()
        end = data.find(b"endstream", start)
        if end < 0:
            break
        header = data[max(0, match.start() - 500) : match.start()]
        if b"/Image" in header or b"/DCTDecode" in header or b"/JPXDecode" in header:
            continue
        raw = data[start:end].rstrip(b"\r\n")
        decoded: bytes | None = None
        if b"/FlateDecode" in header or raw.startswith((b"x\x9c", b"x\xda", b"x\x01")):
            try:
                decoded = zlib.decompress(raw)
            except zlib.error:
                try:
                    decoded = zlib.decompressobj().decompress(raw)
                except zlib.error:
                    decoded = None
        if decoded is None:
            decoded = raw
        if b"Tj" not in decoded and b"TJ" not in decoded:
            continue
        decoded_count += 1
        lines.extend(_pdf_content_lines(decoded.decode("latin-1", "replace")))
    text = _clean_text("\n".join(lines), limit=max_chars)
    if len(text) < 20:
        raise DocExtractError(
            "No readable text found in this PDF (scanned/image PDFs need OCR and are not supported)"
        )
    return "pdf", title[:200], text


def _extract_pptx(
    data: bytes, filename: str, max_chars: int = MAX_DOC_TEXT_CHARS
) -> tuple[str, str, str]:
    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as exc:
        raise DocExtractError("That PPTX file is not a valid presentation archive") from exc
    with archive:
        infos = archive.infolist()
        if len(infos) > MAX_ZIP_ENTRIES:
            raise DocExtractError("PPTX file contains too many entries")
        total_uncompressed = sum(max(0, info.file_size) for info in infos)
        if total_uncompressed > MAX_ZIP_UNCOMPRESSED_BYTES:
            raise DocExtractError("PPTX file is too large after decompression")
        slides: list[tuple[int, str]] = []
        for info in infos:
            match = re.fullmatch(r"ppt/slides/slide(\d+)\.xml", info.filename)
            if match:
                slides.append((int(match.group(1)), info.filename))
        if not slides:
            raise DocExtractError("No slides found in this PPTX file")
        slides.sort()
        lines: list[str] = []
        for _number, name in slides[:MAX_SLIDES]:
            try:
                xml = archive.read(name)
                root = ElementTree.fromstring(xml)
            except (KeyError, zipfile.BadZipFile, ElementTree.ParseError) as exc:
                raise DocExtractError("Could not read text from this PPTX file") from exc
            for paragraph in root.iter(f"{DRAWING_NS}p"):
                texts = [node.text or "" for node in paragraph.iter(f"{DRAWING_NS}t")]
                line = " ".join(" ".join(texts).split())
                if line:
                    lines.append(line)
    text = _clean_text("\n".join(lines), limit=max_chars)
    if len(text) < 2:
        raise DocExtractError("No readable text found in this presentation")
    title = lines[0][:120] if lines else PurePath(filename or "slides.pptx").stem
    return "pptx", title, text


def extract_document(
    filename: str,
    content_type: str,
    data: bytes,
    max_chars: int = MAX_DOC_TEXT_CHARS,
) -> tuple[str, str, str]:
    """Return ``(kind, title, text)`` for a PDF or PPTX upload."""
    if not data:
        raise DocExtractError("File is empty")
    if len(data) > MAX_DOC_BYTES:
        raise DocExtractError(f"File is larger than {MAX_DOC_BYTES // (1024 * 1024)} MB")
    kind = detect_kind(filename, content_type)
    if kind == "pdf":
        return _extract_pdf(data, filename, max_chars)
    return _extract_pptx(data, filename, max_chars)
