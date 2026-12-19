from __future__ import annotations

import io
import json
import zipfile
from datetime import UTC, datetime, timedelta
from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def _client(tmp_path: Path) -> tuple[TestClient, Settings]:
    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        _env_file=None,  # type: ignore[call-arg]
    )
    app = create_app(settings)
    return TestClient(app), settings


def _persona_id(client: TestClient, name: str = "Nova") -> str:
    return str(next(p["id"] for p in client.get("/api/personas").json() if p["name"] == name))


def _seed_data(client: TestClient, settings: Settings) -> dict[str, str]:
    persona_id = _persona_id(client)
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 24
    uploaded = client.post(
        f"/api/personas/{persona_id}/photo",
        files={"photo": ("face.png", png, "image/png")},
    )
    assert uploaded.status_code == 200
    memory = client.post(
        f"/api/personas/{persona_id}/memories",
        json={"content": "Likes green tea in the morning.", "source_quote": "I love green tea"},
    )
    assert memory.status_code == 201

    conversation = client.post("/api/conversations", json={"persona_id": persona_id}).json()
    conversation_id = str(conversation["id"])
    message = client.post(
        f"/api/conversations/{conversation_id}/messages",
        json={"content": "Hello from the privacy archive test."},
    )
    assert message.status_code == 200

    notes_dir = settings.home / "notes"
    notes_dir.mkdir(parents=True, exist_ok=True)
    (notes_dir / "note-archive1.md").write_text("Buy milk\nCall Sam", encoding="utf-8")

    due = (datetime.now(UTC) + timedelta(hours=2)).isoformat()
    task = client.post(
        "/api/tasks",
        json={"title": "Archive reminder", "due_at": due, "persona_id": persona_id},
    )
    assert task.status_code == 201

    knowledge = client.post(
        f"/api/personas/{persona_id}/knowledge",
        files={"file": ("guide.txt", b"Spaceships travel between stars.", "text/plain")},
        data={"title": "Space guide"},
    )
    assert knowledge.status_code == 201

    channel = client.post(
        "/api/channels",
        json={
            "persona_id": persona_id,
            "name": "Archive channel",
            "allowed_cidrs": "203.0.113.0/24",
            "rate_limit_per_minute": 5,
        },
    )
    assert channel.status_code == 201
    channel_token = str(channel.json()["token"])

    share = client.post(
        "/api/shares",
        json={
            "resource_type": "conversation",
            "resource_id": conversation_id,
            "password": "share-secret-password",
        },
    )
    assert share.status_code == 201
    share_token = str(share.json()["token"])

    wellbeing = client.put(
        "/api/wellbeing/settings", json={"daily_minutes": 30, "minor_mode": False}
    )
    assert wellbeing.status_code == 200

    return {
        "persona_id": persona_id,
        "conversation_id": conversation_id,
        "channel_token": channel_token,
        "share_token": share_token,
    }


def _zip_text(archive: zipfile.ZipFile) -> str:
    parts = []
    for name in archive.namelist():
        parts.append(archive.read(name).decode("utf-8", errors="ignore"))
    return "\n".join(parts)


def test_data_archive_export_contains_user_data_and_excludes_secrets(tmp_path: Path) -> None:
    client, settings = _client(tmp_path)
    with client:
        seeded = _seed_data(client, settings)
        persona_id = seeded["persona_id"]
        response = client.get("/api/data/export")
        assert response.status_code == 200
        assert response.headers["content-type"] == "application/zip"
        disposition = response.headers["content-disposition"]
        assert "attachment" in disposition
        assert disposition.startswith('attachment; filename="avatar-data-archive-')
        assert disposition.endswith('.zip"')

        with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
            names = set(archive.namelist())
            assert {
                "manifest.json",
                "personas.json",
                "memories.json",
                "memory_candidates.json",
                "conversations.json",
                "coach_sessions.json",
                "notes.json",
                "tasks.json",
                "knowledge.json",
                "channels.json",
                "shares.json",
                "render_jobs.json",
                "presenter_scripts.json",
                "consents.json",
                "watermarks.json",
                "integrations.json",
                "users.json",
                "local_settings.json",
                "settings_summary.json",
                "audit.jsonl",
                "deletion_report.json",
            } <= names
            assert any(name.startswith(f"media/personas/{persona_id}/") for name in names)
            assert any(name.startswith("knowledge/") and name.endswith(".txt") for name in names)

            manifest = json.loads(archive.read("manifest.json").decode("utf-8"))
            assert manifest["format"] == "avatar-data-archive-v1"
            assert manifest["app"]["name"] == "Avatar"
            assert manifest["files"] == sorted(names - {"manifest.json"})
            counts = manifest["counts"]
            assert counts["conversations"] == 1
            assert counts["messages"] == 2
            assert counts["memories"] == 1
            assert counts["notes"] == 1
            assert counts["tasks"] == 1
            assert counts["knowledge_documents"] == 1
            assert counts["knowledge_chunks"] >= 1
            assert counts["channels"] == 1
            assert counts["shares"] == 1
            assert counts["personas"] >= 1
            assert any("API keys" in item for item in manifest["excluded"])

            persona_payload = json.loads(archive.read("personas.json").decode("utf-8"))
            nova = next(item for item in persona_payload if item["id"] == persona_id)
            assert nova["name"] == "Nova"
            assert nova["system_prompt"]
            assert nova["photo_file"].startswith(f"media/personas/{persona_id}/")
            assert archive.read(nova["photo_file"]).startswith(b"\x89PNG")

            memories = json.loads(archive.read("memories.json").decode("utf-8"))
            assert memories[0]["content"] == "Likes green tea in the morning."
            assert memories[0]["provenance"]["source_type"] == "manual"
            assert memories[0]["provenance"]["source_quote"] == "I love green tea"

            conversations = json.loads(archive.read("conversations.json").decode("utf-8"))
            assert len(conversations) == 1
            roles = [item["role"] for item in conversations[0]["messages"]]
            assert roles == ["user", "assistant"]
            assert conversations[0]["messages"][0]["content"] == (
                "Hello from the privacy archive test."
            )

            notes = json.loads(archive.read("notes.json").decode("utf-8"))
            assert notes == [
                {
                    "filename": "note-archive1.md",
                    "content": "Buy milk\nCall Sam",
                    "modified_at": notes[0]["modified_at"],
                }
            ]
            tasks = json.loads(archive.read("tasks.json").decode("utf-8"))
            assert tasks[0]["title"] == "Archive reminder"

            knowledge = json.loads(archive.read("knowledge.json").decode("utf-8"))
            assert knowledge[0]["title"] == "Space guide"
            assert "Spaceships travel between stars." in archive.read(
                knowledge[0]["text_file"]
            ).decode("utf-8")

            channels = json.loads(archive.read("channels.json").decode("utf-8"))
            assert channels[0]["name"] == "Archive channel"
            assert channels[0]["allowed_cidrs"] == "203.0.113.0/24"
            assert channels[0]["rate_limit_per_minute"] == 5
            assert "token" not in channels[0]
            shares = json.loads(archive.read("shares.json").decode("utf-8"))
            assert shares[0]["protected"] is True
            assert "token" not in shares[0]
            assert "password_hash" not in shares[0]

            settings_payload = json.loads(archive.read("settings_summary.json").decode("utf-8"))
            assert "api_key" not in json.dumps(settings_payload).lower()
            local_settings = json.loads(archive.read("local_settings.json").decode("utf-8"))
            keys = {row["key"]: row["value"] for row in local_settings}
            assert keys.get("wellbeing_daily_minutes") == "30"

            all_text = _zip_text(archive)
            assert seeded["channel_token"] not in all_text
            assert seeded["share_token"] not in all_text
            assert "share-secret-password" not in all_text

            report = json.loads(archive.read("deletion_report.json").decode("utf-8"))
            assert report["format"] == "avatar-deletion-report-v1"
            assert report["audit"]["verified"] is True

        audit = client.get("/api/audit").json()
        events = [entry["event"] for entry in audit]
        assert "data_archive_exported" in events


def test_deletion_report_tracks_forget_conversation_note_and_persona_deletes(
    tmp_path: Path,
) -> None:
    client, settings = _client(tmp_path)
    with client:
        seeded = _seed_data(client, settings)
        persona_id = seeded["persona_id"]
        conversation_id = seeded["conversation_id"]

        # Forget memories through the privacy flow (creates a receipt + audit event).
        forgotten = client.post(f"/api/personas/{persona_id}/forget", json={"scopes": ["memories"]})
        assert forgotten.status_code == 200
        receipt = forgotten.json()
        # Delete a conversation and a note to produce more deletion events.
        assert client.delete(f"/api/conversations/{conversation_id}").status_code == 204
        assert client.delete("/api/notes/note-archive1.md").status_code == 204

        report_response = client.get("/api/data/deletion-report")
        assert report_response.status_code == 200
        assert report_response.headers["content-type"].startswith("application/json")
        disposition = report_response.headers["content-disposition"]
        assert disposition.startswith('attachment; filename="avatar-deletion-report-')
        assert disposition.endswith('.json"')
        report = report_response.json()
        assert report["format"] == "avatar-deletion-report-v1"
        assert report["app"]["name"] == "Avatar"
        assert report["audit"]["verified"] is True
        assert report["audit"]["entries"] >= 3
        assert report["audit"]["tail_hash"]
        by_event = report["summary"]["by_event"]
        assert by_event["data_forgotten"] == 1
        assert by_event["conversation_deleted"] == 1
        assert by_event["note_deleted"] == 1
        assert report["summary"]["deletion_events"] == sum(by_event.values())
        events = [entry["event"] for entry in report["deletions"]]
        assert set(events) >= {"data_forgotten", "conversation_deleted", "note_deleted"}
        # Newest deletion first; data_forgotten happened before the deletes.
        assert events[0] == "note_deleted"
        forgotten_entry = next(
            entry for entry in report["deletions"] if entry["event"] == "data_forgotten"
        )
        assert forgotten_entry["receipt_id"] == receipt["receipt_id"]
        assert forgotten_entry["scopes"] == ["memories"]
        assert forgotten_entry["deleted"]["memories"] == 1
        conversation_entry = next(
            entry for entry in report["deletions"] if entry["event"] == "conversation_deleted"
        )
        assert conversation_entry["conversation_id"] == conversation_id
        assert conversation_entry["messages"] == 2

        # Deleting an imported persona is recorded as a metadata-only audit event.
        temp = client.post(
            "/api/personas", json={"name": "Temporary persona", "mode": "coach"}
        ).json()
        assert client.delete(f"/api/personas/{temp['id']}").status_code == 204
        refreshed = client.get("/api/data/deletion-report").json()
        deleted_persona = next(
            entry for entry in refreshed["deletions"] if entry["event"] == "persona_deleted"
        )
        assert deleted_persona["persona_id"] == temp["id"]
        assert refreshed["audit"]["verified"] is True

        audit_events = [entry["event"] for entry in client.get("/api/audit").json()]
        assert "deletion_report_exported" in audit_events
