from __future__ import annotations

import json
import zipfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.backup import BACKUP_FORMAT, BackupError, create_backup, restore_backup


def _settings(home: Path) -> Settings:
    return Settings(home=home, llm_provider="mock", _env_file=None)  # type: ignore[call-arg]


def _seed_client(tmp_path: Path) -> tuple[TestClient, Settings, str]:
    settings = _settings(tmp_path / "home")
    client = TestClient(create_app(settings))
    with client:
        persona = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        persona_id = str(persona["id"])
        memory = client.post(
            f"/api/personas/{persona_id}/memories", json={"content": "Backup memory note."}
        )
        assert memory.status_code == 201
        notes_dir = settings.home / "notes"
        notes_dir.mkdir(parents=True, exist_ok=True)
        (notes_dir / "note-backup1.md").write_text("Remember the backup", encoding="utf-8")
        png = b"\x89PNG\r\n\x1a\n" + b"0" * 16
        uploaded = client.post(
            f"/api/personas/{persona_id}/photo",
            files={"photo": ("face.png", png, "image/png")},
        )
        assert uploaded.status_code == 200
    client.close()
    return client, settings, persona_id


def test_backup_and_restore_roundtrip_data_and_media(tmp_path: Path) -> None:
    _client, settings, persona_id = _seed_client(tmp_path)
    backup_path = tmp_path / "backups" / "test-backup.zip"
    summary = create_backup(settings, backup_path)
    assert backup_path.is_file()
    assert summary["file_count"] >= 3
    assert summary["total_bytes"] > 0
    assert summary["bytes"] == backup_path.stat().st_size

    with zipfile.ZipFile(backup_path) as archive:
        names = set(archive.namelist())
        assert {"manifest.json", "avatar.db", "notes/note-backup1.md"} <= names
        assert any(name.startswith(f"media/personas/{persona_id}/") for name in names)
        manifest = json.loads(archive.read("manifest.json"))
        assert manifest["format"] == BACKUP_FORMAT
        assert manifest["app"]["name"] == "Avatar"
        assert manifest["file_count"] == len(manifest["files"])
        assert manifest["files"][0]["path"] == "avatar.db"

    # Restore into a fresh home and verify the restored app sees the data.
    restored_settings = _settings(tmp_path / "restored-home")
    result = restore_backup(restored_settings, backup_path)
    assert result["restored_files"] == summary["file_count"]
    assert result["previous_home"] is None
    assert (restored_settings.home / "notes" / "note-backup1.md").read_text(
        encoding="utf-8"
    ) == "Remember the backup"
    with TestClient(create_app(restored_settings)) as client:
        persona = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        memories = client.get(f"/api/personas/{persona['id']}/memories").json()
        assert any(item["content"] == "Backup memory note." for item in memories)
        assert persona["photo_url"]


def test_restore_keeps_existing_home_aside_and_validation_failures(tmp_path: Path) -> None:
    _client, settings, _persona_id = _seed_client(tmp_path)
    backup_path = tmp_path / "test-backup.zip"
    create_backup(settings, backup_path)

    occupied = _settings(tmp_path / "occupied")
    occupied.home.mkdir(parents=True)
    marker = occupied.home / "keep.txt"
    marker.write_text("existing data", encoding="utf-8")
    with pytest.raises(BackupError, match="not empty"):
        restore_backup(occupied, backup_path)
    assert marker.is_file()
    result = restore_backup(occupied, backup_path, force=True)
    assert result["previous_home"] is not None
    previous = Path(str(result["previous_home"]))
    assert (previous / "keep.txt").read_text(encoding="utf-8") == "existing data"
    assert (occupied.home / "avatar.db").is_file()

    not_found = tmp_path / "missing.zip"
    with pytest.raises(BackupError, match="not found"):
        restore_backup(_settings(tmp_path / "x"), not_found)
    bad = tmp_path / "bad.zip"
    bad.write_text("not a zip", encoding="utf-8")
    with pytest.raises(BackupError, match="readable ZIP"):
        restore_backup(_settings(tmp_path / "x"), bad)

    def make_zip(path: Path, manifest: dict | None, entries: dict[str, bytes]) -> None:
        with zipfile.ZipFile(path, "w") as archive:
            if manifest is not None:
                archive.writestr("manifest.json", json.dumps(manifest))
            for name, payload in entries.items():
                archive.writestr(name, payload)

    no_manifest = tmp_path / "no-manifest.zip"
    make_zip(no_manifest, None, {"avatar.db": b"x"})
    with pytest.raises(BackupError, match="manifest"):
        restore_backup(_settings(tmp_path / "y"), no_manifest)
    wrong_format = tmp_path / "wrong.zip"
    make_zip(wrong_format, {"format": "other", "files": []}, {"avatar.db": b"x"})
    with pytest.raises(BackupError, match="Unsupported"):
        restore_backup(_settings(tmp_path / "y"), wrong_format)
    no_db = tmp_path / "no-db.zip"
    make_zip(no_db, {"format": BACKUP_FORMAT, "files": []}, {})
    with pytest.raises(BackupError, match="database"):
        restore_backup(_settings(tmp_path / "y"), no_db)
    traversal = tmp_path / "traversal.zip"
    make_zip(
        traversal,
        {
            "format": BACKUP_FORMAT,
            "files": [
                {"path": "avatar.db"},
                {"path": "../evil.txt"},
            ],
        },
        {"avatar.db": b"db", "../evil.txt": b"evil"},
    )
    with pytest.raises(BackupError, match="Unsafe path"):
        restore_backup(_settings(tmp_path / "traversal-home"), traversal)
    assert not (tmp_path / "evil.txt").exists()
    checksum = tmp_path / "checksum.zip"
    make_zip(
        checksum,
        {
            "format": BACKUP_FORMAT,
            "files": [
                {"path": "avatar.db", "sha256": "0" * 64},
            ],
        },
        {"avatar.db": b"db"},
    )
    with pytest.raises(BackupError, match="Checksum mismatch"):
        restore_backup(_settings(tmp_path / "checksum-home"), checksum)


def test_cli_backup_and_restore_commands(tmp_path: Path, capsys) -> None:  # type: ignore[no-untyped-def]
    from avatar.cli import main

    _client, settings, _persona_id = _seed_client(tmp_path)
    output = tmp_path / "cli-backup.zip"
    assert main(["backup", "--home", str(settings.home), "--output", str(output)]) == 0
    captured = capsys.readouterr()
    assert "Backup written" in captured.out
    assert output.is_file()

    target_home = tmp_path / "cli-restored"
    assert main(["restore", "--from", str(output), "--home", str(target_home)]) == 0
    captured = capsys.readouterr()
    assert "Restored" in captured.out and str(target_home) in captured.out
    assert (target_home / "avatar.db").is_file()

    assert (
        main(["restore", "--from", str(tmp_path / "missing.zip"), "--home", str(target_home)]) == 1
    )
    assert "Backup error" in capsys.readouterr().out


def test_backup_download_and_restore_api_endpoints(tmp_path: Path) -> None:
    _client, settings, _persona_id = _seed_client(tmp_path)
    with TestClient(create_app(settings)) as client:
        downloaded = client.get("/api/data/backup")
        assert downloaded.status_code == 200
        assert downloaded.headers["content-type"].startswith("application/zip")
        assert "avatar-backup-" in downloaded.headers["content-disposition"]
        assert downloaded.content.startswith(b"PK")

        refused = client.post(
            "/api/data/restore",
            files={"file": ("backup.zip", downloaded.content, "application/zip")},
            data={"force": "false"},
        )
        assert refused.status_code == 400
        assert "not empty" in refused.json()["detail"].lower()

        garbage = client.post(
            "/api/data/restore",
            files={"file": ("bad.zip", b"not a zip", "application/zip")},
            data={"force": "true"},
        )
        assert garbage.status_code == 400
        assert "zip" in garbage.json()["detail"].lower()
