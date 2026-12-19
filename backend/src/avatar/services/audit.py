"""Append-only, hash-chained local audit log for agent approvals and tool actions."""

from __future__ import annotations

import hashlib
import json
import threading
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

GENESIS_HASH = "0" * 64


class AuditLog:
    def __init__(self, home: Path) -> None:
        self.path = home / "audit.jsonl"
        self._lock = threading.Lock()

    def _tail_hash(self) -> str:
        if not self.path.is_file():
            return GENESIS_HASH
        try:
            with self.path.open("rb") as handle:
                handle.seek(0, 2)
                size = handle.tell()
                if size == 0:
                    return GENESIS_HASH
                block = min(size, 8192)
                handle.seek(-block, 2)
                lines = [line for line in handle.read().splitlines() if line.strip()]
            if not lines:
                return GENESIS_HASH
            entry = json.loads(lines[-1].decode("utf-8"))
            value = entry.get("hash")
            return value if isinstance(value, str) and len(value) == 64 else GENESIS_HASH
        except (OSError, ValueError, UnicodeDecodeError):
            return GENESIS_HASH

    @staticmethod
    def _digest(prev_hash: str, payload: str) -> str:
        return hashlib.sha256((prev_hash + payload).encode("utf-8")).hexdigest()

    def record(self, event: str, **fields: Any) -> dict[str, Any]:
        with self._lock:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            prev_hash = self._tail_hash()
            entry: dict[str, Any] = {
                "ts": datetime.now(UTC).isoformat(),
                "event": event,
                **fields,
                "prev_hash": prev_hash,
            }
            payload = json.dumps(entry, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
            entry["hash"] = self._digest(prev_hash, payload)
            with self.path.open("a", encoding="utf-8") as handle:
                handle.write(json.dumps(entry, ensure_ascii=False, sort_keys=True) + "\n")
            return entry

    def recent(self, limit: int = 100) -> list[dict[str, Any]]:
        if not self.path.is_file():
            return []
        entries: list[dict[str, Any]] = []
        try:
            for line in self.path.read_text(encoding="utf-8").splitlines():
                if not line.strip():
                    continue
                try:
                    item = json.loads(line)
                except ValueError:
                    continue
                if isinstance(item, dict):
                    entries.append(item)
        except OSError:
            return []
        return list(reversed(entries[-max(1, limit) :]))

    def event_counts(self) -> dict[str, int]:
        counts: dict[str, int] = {}
        for entry in self.recent(100000):
            event = str(entry.get("event", ""))
            if event:
                counts[event] = counts.get(event, 0) + 1
        return counts

    def summary(self) -> dict[str, object]:
        lines: list[str] = []
        if self.path.is_file():
            try:
                lines = [
                    line
                    for line in self.path.read_text(encoding="utf-8").splitlines()
                    if line.strip()
                ]
            except OSError:
                lines = []
        tail_hash = None
        if lines:
            try:
                last = json.loads(lines[-1])
                if isinstance(last, dict) and isinstance(last.get("hash"), str):
                    tail_hash = last["hash"]
            except ValueError:
                tail_hash = None
        return {"verified": self.verify(), "entries": len(lines), "tail_hash": tail_hash}

    def verify(self) -> bool:
        if not self.path.is_file():
            return True
        prev = GENESIS_HASH
        try:
            lines = self.path.read_text(encoding="utf-8").splitlines()
        except OSError:
            return False
        for line in lines:
            if not line.strip():
                continue
            try:
                entry = json.loads(line)
            except ValueError:
                return False
            if not isinstance(entry, dict):
                return False
            recorded_hash = entry.pop("hash", None)
            if entry.get("prev_hash") != prev or not isinstance(recorded_hash, str):
                return False
            payload = json.dumps(entry, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
            if self._digest(prev, payload) != recorded_hash:
                return False
            prev = recorded_hash
        return True
