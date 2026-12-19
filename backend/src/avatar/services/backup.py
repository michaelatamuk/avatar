"""Local backup and restore for an Avatar home directory (plan G1)."""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import sqlite3
import tempfile
import zipfile
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from avatar import APP_NAME, __version__
from avatar.config import Settings

BACKUP_FORMAT = "avatar-backup-v1"
_SKIP_SUFFIXES = (".tmp", ".lock")
_SKIP_PARTS = {"__pycache__", "backups"}


class BackupError(RuntimeError):
    """User-safe backup/restore error."""


def _snapshot_database(source_db: Path, target_db: Path) -> None:
    try:
        source = sqlite3.connect(f"file:{source_db.as_posix()}?mode=ro", uri=True)
        try:
            target = sqlite3.connect(target_db)
            try:
                source.backup(target)
            finally:
                target.close()
        finally:
            source.close()
    except sqlite3.Error as exc:
        raise BackupError(f"Could not snapshot the database: {exc}") from exc


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def create_backup(settings: Settings, output: Path | None = None) -> dict[str, Any]:
    """Create a consistent ZIP backup of the Avatar home directory."""
    home = settings.home.resolve()
    db_path = home / "avatar.db"
    if not db_path.is_file():
        raise BackupError("No Avatar database found in this home directory")
    if output is None:
        stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M%S")
        output = Path.cwd() / f"avatar-backup-{stamp}.zip"
    output = output.expanduser().resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    if output == db_path:
        raise BackupError("Backup output cannot overwrite the database")
    files: list[dict[str, Any]] = []
    total_bytes = 0
    with tempfile.TemporaryDirectory(prefix="avatar-backup-") as tmp:
        snapshot = Path(tmp) / "avatar.db"
        _snapshot_database(db_path, snapshot)
        with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.write(snapshot, "avatar.db")
            size = snapshot.stat().st_size
            files.append({"path": "avatar.db", "bytes": size, "sha256": _sha256_file(snapshot)})
            total_bytes += size
            for path in sorted(home.rglob("*")):
                if not path.is_file():
                    continue
                relative = path.relative_to(home)
                if relative.as_posix() == "avatar.db":
                    continue
                if any(part in _SKIP_PARTS for part in relative.parts):
                    continue
                if path.name.endswith(_SKIP_SUFFIXES) or ".tmp." in path.name:
                    continue
                if path.resolve() == output:
                    continue
                arcname = relative.as_posix()
                archive.write(path, arcname)
                size = path.stat().st_size
                total_bytes += size
                files.append({"path": arcname, "bytes": size, "sha256": _sha256_file(path)})
            manifest = {
                "format": BACKUP_FORMAT,
                "app": {"name": APP_NAME, "version": __version__},
                "created_at": datetime.now(UTC).isoformat(timespec="seconds"),
                "files": files,
                "file_count": len(files),
                "total_bytes": total_bytes,
            }
            archive.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))
    return {
        "output": str(output),
        "file_count": len(files),
        "total_bytes": total_bytes,
        "bytes": output.stat().st_size,
    }


def _safe_member(name: str, home: Path) -> Path:
    if name.startswith(("/", "\\")) or ":" in name.split("/")[0]:
        raise BackupError(f"Unsafe path in backup: {name[:80]}")
    parts = Path(name).parts
    if any(part in {"..", ""} for part in parts):
        raise BackupError(f"Unsafe path in backup: {name[:80]}")
    target = (home / name).resolve()
    if not target.is_relative_to(home.resolve()):
        raise BackupError(f"Unsafe path in backup: {name[:80]}")
    return target


def restore_backup(settings: Settings, source: Path, *, force: bool = False) -> dict[str, Any]:
    """Restore a backup into the target home; non-empty homes need force and are kept aside."""
    source = source.expanduser().resolve()
    if not source.is_file():
        raise BackupError("Backup file not found")
    try:
        archive = zipfile.ZipFile(source)
    except (zipfile.BadZipFile, OSError) as exc:
        raise BackupError("This file is not a readable ZIP backup") from exc
    with archive:
        try:
            manifest = json.loads(archive.read("manifest.json").decode("utf-8"))
        except (KeyError, ValueError, UnicodeDecodeError) as exc:
            raise BackupError("Backup manifest is missing or invalid") from exc
        if not isinstance(manifest, dict) or manifest.get("format") != BACKUP_FORMAT:
            raise BackupError("Unsupported backup format")
        listed = manifest.get("files")
        if not isinstance(listed, list):
            raise BackupError("Backup manifest has no file list")
        expected = {
            str(item.get("path")): item
            for item in listed
            if isinstance(item, dict) and isinstance(item.get("path"), str)
        }
        if "avatar.db" not in expected:
            raise BackupError("Backup does not contain an Avatar database")
        home = settings.home.resolve()
        previous: Path | None = None
        if home.exists() and any(home.iterdir()):
            if not force:
                raise BackupError(
                    "Target home is not empty; pass --force to keep the existing home aside"
                )
            stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M%S")
            previous = home.with_name(f"{home.name}.pre-restore-{stamp}")
            home.rename(previous)
        home.mkdir(parents=True, exist_ok=True)
        restored = 0
        try:
            for info in archive.infolist():
                name = info.filename
                if info.is_dir() or name == "manifest.json":
                    continue
                target = _safe_member(name, home)
                entry = expected.get(name)
                if entry is None:
                    continue
                target.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(info) as src_handle, target.open("wb") as dst_handle:
                    shutil.copyfileobj(src_handle, dst_handle)
                digest = _sha256_file(target)
                recorded = entry.get("sha256")
                if isinstance(recorded, str) and recorded and digest != recorded:
                    raise BackupError(f"Checksum mismatch for {name}")
                restored += 1
        except BackupError:
            if previous is not None and not home.exists():
                previous.rename(home)
            raise
    return {
        "home": str(home),
        "restored_files": restored,
        "previous_home": str(previous) if previous is not None else None,
        "created_at": manifest.get("created_at"),
    }


def backup_summary_path(output: Path) -> str:
    return os.fspath(output)
