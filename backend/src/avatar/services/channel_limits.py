"""Visitor-channel hardening helpers (plan E1): IP allowlists, rate limits, concurrency."""

from __future__ import annotations

import ipaddress
import re
import threading
import time
from collections import deque
from collections.abc import Callable

SPLIT_PATTERN = re.compile(r"[\s,;]+")
MAX_CIDR_ENTRIES = 50


def normalize_cidrs(value: str) -> str:
    """Validate and canonically re-serialize a comma/space separated IP/CIDR allowlist."""
    entries = [item for item in SPLIT_PATTERN.split(value.strip()) if item]
    if len(entries) > MAX_CIDR_ENTRIES:
        raise ValueError(f"At most {MAX_CIDR_ENTRIES} IP addresses or CIDR ranges are allowed")
    normalized: list[str] = []
    for entry in entries:
        try:
            network = ipaddress.ip_network(entry, strict=False)
        except ValueError as exc:
            raise ValueError(f"Invalid IP address or CIDR range: {entry[:60]}") from exc
        text_value = (
            str(network.network_address)
            if network.prefixlen == network.max_prefixlen
            else str(network)
        )
        if text_value not in normalized:
            normalized.append(text_value)
    joined = ", ".join(normalized)
    if len(joined) > 1000:
        raise ValueError("The IP allowlist is too long")
    return joined


def client_ip_allowed(allowed_cidrs: str, client_ip: str | None) -> bool:
    if not allowed_cidrs.strip():
        return True
    if not client_ip:
        return False
    try:
        address = ipaddress.ip_address(client_ip.strip())
    except ValueError:
        return False
    for entry in SPLIT_PATTERN.split(allowed_cidrs.strip()):
        if not entry:
            continue
        try:
            network = ipaddress.ip_network(entry, strict=False)
        except ValueError:
            continue
        if address.version == network.version and address in network:
            return True
    return False


class ChannelLimiter:
    """In-memory sliding-window rate limiter and concurrency counter per channel."""

    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._lock = threading.Lock()
        self._hits: dict[tuple[str, str], deque[float]] = {}
        self._active: dict[str, int] = {}

    def allow_request(
        self, channel_id: str, client_ip: str, limit: int, window_seconds: float = 60.0
    ) -> bool:
        if limit <= 0:
            return True
        now = self._clock()
        with self._lock:
            bucket = self._hits.setdefault((channel_id, client_ip), deque())
            cutoff = now - window_seconds
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= limit:
                return False
            bucket.append(now)
            return True

    def acquire(self, channel_id: str, cap: int) -> bool:
        if cap <= 0:
            return True
        with self._lock:
            active = self._active.get(channel_id, 0)
            if active >= cap:
                return False
            self._active[channel_id] = active + 1
            return True

    def release(self, channel_id: str) -> None:
        with self._lock:
            active = self._active.get(channel_id, 0)
            if active <= 1:
                self._active.pop(channel_id, None)
            else:
                self._active[channel_id] = active - 1

    def active_count(self, channel_id: str) -> int:
        with self._lock:
            return self._active.get(channel_id, 0)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()
            self._active.clear()
