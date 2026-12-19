from __future__ import annotations

import time
from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


class FakeVoice:
    def transcribe(
        self, data: bytes, filename: str = "", content_type: str = ""
    ) -> dict[str, object]:
        return {"text": "My own voice sample transcript.", "language": "en"}

    def synthesize(self, text: str, **kwargs: object) -> bytes:
        return b"RIFFwav"

    def lipsync(self, *args: object) -> bytes:
        return b"\x00\x00\x00\x18ftypmp42video"


def _client(tmp_path: Path) -> TestClient:
    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        auto_memory=False,
        _env_file=None,  # type: ignore[call-arg]
    )
    return TestClient(create_app(settings, voice=FakeVoice()))  # type: ignore[arg-type]


def _persona(client: TestClient) -> str:
    return str(next(p["id"] for p in client.get("/api/personas").json() if p["name"] == "Nova"))


def _seed(client: TestClient, persona_id: str) -> dict[str, str]:
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 16
    assert (
        client.post(
            f"/api/personas/{persona_id}/photo", files={"photo": ("face.png", png, "image/png")}
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/personas/{persona_id}/voice",
            files={"voice_sample": ("sample.webm", b"voice-data", "audio/webm")},
            data={"consent": "true"},
        ).status_code
        == 200
    )
    conversation_id = client.post("/api/conversations", json={"persona_id": persona_id}).json()[
        "id"
    ]
    client.post(
        f"/api/conversations/{conversation_id}/messages", json={"content": "Remember I like tea"}
    )
    client.post(
        f"/api/personas/{persona_id}/memories",
        json={"content": "Likes tea", "source_quote": "I like tea"},
    )
    job = client.post(
        "/api/presenter/jobs",
        json={"persona_id": persona_id, "title": "Privacy clip", "script": "Hello"},
    ).json()
    deadline = time.time() + 5
    while time.time() < deadline:
        if client.get(f"/api/presenter/jobs/{job['id']}").json()["status"] == "ready":
            break
        time.sleep(0.05)
    share = client.post(
        "/api/shares", json={"resource_type": "render", "resource_id": job["id"]}
    ).json()
    chat_share = client.post(
        "/api/shares", json={"resource_type": "conversation", "resource_id": conversation_id}
    ).json()
    return {
        "conversation_id": conversation_id,
        "job_id": job["id"],
        "share_id": share["id"],
        "chat_share_id": chat_share["id"],
        "share_token": share["token"],
        "chat_share_token": chat_share["token"],
    }


def test_data_summary_reports_counts_and_sizes(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        persona_id = _persona(client)
        ids = _seed(client, persona_id)
        summary = client.get(f"/api/personas/{persona_id}/data-summary").json()
        assert summary["persona_id"] == persona_id
        counts = summary["counts"]
        assert counts["conversations"] == 1
        assert counts["messages"] >= 2
        assert counts["memories"] == 1
        assert counts["renders"] == 1
        assert counts["share_links"] == 2
        assert summary["bytes"]["photo"] > 0
        assert summary["bytes"]["voice_sample"] == len(b"voice-data")
        assert summary["bytes"]["renders"] > 0
        assert summary["voice"] == {"custom": True, "consented": True}
        assert summary["scopes"] == {
            "memories": 1,
            "knowledge": 0,
            "conversations": 1,
            "renders": 1,
            "voice": 1,
            "shares": 2,
        }
        assert "Likes tea" not in str(summary)
        assert client.get("/api/personas/missing/data-summary").status_code == 404
        assert ids["job_id"]


def test_forget_memories_only_leaves_other_scopes(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        persona_id = _persona(client)
        _seed(client, persona_id)
        receipt = client.post(f"/api/personas/{persona_id}/forget", json={"scopes": ["memories"]})
        assert receipt.status_code == 200
        body = receipt.json()
        assert body["persona_id"] == persona_id
        assert body["scopes"] == ["memories"]
        assert body["deleted"] == {"memories": 1}
        assert body["receipt_id"]
        summary = client.get(f"/api/personas/{persona_id}/data-summary").json()
        assert summary["counts"]["memories"] == 0
        assert summary["counts"]["conversations"] == 1
        assert summary["counts"]["renders"] == 1
        assert summary["voice"]["custom"] is True
        audit = client.get("/api/audit").json()
        forgotten = next(entry for entry in audit if entry["event"] == "data_forgotten")
        assert forgotten["receipt_id"] == body["receipt_id"]
        assert forgotten["deleted"] == {"memories": 1}
        assert "Likes tea" not in str(forgotten)
        assert (
            client.post(f"/api/personas/{persona_id}/forget", json={"scopes": []}).status_code
            == 422
        )
        assert (
            client.post(
                f"/api/personas/{persona_id}/forget", json={"scopes": ["unknown"]}
            ).status_code
            == 422
        )


def test_forget_conversations_shares_and_renders(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        persona_id = _persona(client)
        ids = _seed(client, persona_id)
        shares_receipt = client.post(
            f"/api/personas/{persona_id}/forget", json={"scopes": ["shares"]}
        ).json()
        assert shares_receipt["deleted"] == {"share_links": 2}
        assert client.get("/api/shares").json() == []
        assert client.get(f"/api/share/{ids['share_token']}").status_code == 404
        assert client.get(f"/api/share/{ids['chat_share_token']}").status_code == 404
        # Conversations scope removes its messages and the persona shares stay gone.
        conv_receipt = client.post(
            f"/api/personas/{persona_id}/forget", json={"scopes": ["conversations"]}
        ).json()
        assert conv_receipt["deleted"]["conversations"] == 1
        assert conv_receipt["deleted"]["messages"] >= 2
        assert client.get(f"/api/conversations/{ids['conversation_id']}").status_code == 404
        renders_receipt = client.post(
            f"/api/personas/{persona_id}/forget", json={"scopes": ["renders"]}
        ).json()
        assert renders_receipt["deleted"] == {"renders": 1}
        assert client.get(f"/api/presenter/jobs/{ids['job_id']}").status_code == 404
        assert not (tmp_path / "home" / "renders" / f"{ids['job_id']}.mp4").exists()
        summary = client.get(f"/api/personas/{persona_id}/data-summary").json()
        assert summary["counts"]["renders"] == 0
        assert summary["counts"]["share_links"] == 0
        # Voice and photo remain until explicitly forgotten.
        assert summary["voice"]["custom"] is True
        assert summary["bytes"]["photo"] > 0
        client.app.state.render_queue.stop()  # type: ignore[attr-defined]


def test_forget_voice_revokes_consent_and_removes_renders(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        persona_id = _persona(client)
        ids = _seed(client, persona_id)
        receipt = client.post(
            f"/api/personas/{persona_id}/forget", json={"scopes": ["voice"]}
        ).json()
        deleted = receipt["deleted"]
        assert deleted["voice_samples"] == 1
        assert deleted["consents_revoked"] == 1
        assert deleted["renders"] == 1
        summary = client.get(f"/api/personas/{persona_id}/data-summary").json()
        assert summary["voice"] == {"custom": False, "consented": False}
        assert summary["counts"]["renders"] == 0
        assert not (tmp_path / "home" / "renders" / f"{ids['job_id']}.mp4").exists()
        persona = client.get(f"/api/personas/{persona_id}").json()
        assert persona["voice_ready"] is False
        assert persona["photo_url"] is not None
        provenance = client.get(f"/api/personas/{persona_id}/provenance").json()
        assert provenance["voice"]["type"] == "preset"
        assert provenance["voice"]["consent"]["active"] is False
        audit = client.get("/api/audit").json()
        events = [entry["event"] for entry in audit]
        assert "data_forgotten" in events and "consent_revoked" in events
        assert "voice-data" not in str(audit)


def test_forget_photos_removes_only_portrait(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        persona_id = _persona(client)
        _seed(client, persona_id)
        summary_before = client.get(f"/api/personas/{persona_id}/data-summary").json()
        assert summary_before["bytes"]["photo"] > 0
        receipt = client.post(
            f"/api/personas/{persona_id}/forget", json={"scopes": ["photos"]}
        ).json()
        assert receipt["deleted"]["photos"] == 1
        persona = client.get(f"/api/personas/{persona_id}").json()
        assert persona["photo_url"] is None
        assert client.get(f"/api/personas/{persona_id}/photo").status_code == 404
        summary_after = client.get(f"/api/personas/{persona_id}/data-summary").json()
        assert summary_after["bytes"]["photo"] == 0
        assert summary_after["scopes"]["voice"] == summary_before["scopes"]["voice"]
        client.app.state.render_queue.stop()  # type: ignore[attr-defined]
