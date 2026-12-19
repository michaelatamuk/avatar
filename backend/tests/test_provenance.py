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
        return {"text": "This is my own voice speaking clearly.", "language": "en"}

    def synthesize(self, text: str, **kwargs: object) -> bytes:
        return b"RIFFwav"

    def lipsync(self, *args: object) -> bytes:
        return b"\x00\x00\x00\x18ftypmp42video"


def _settings(tmp_path: Path) -> Settings:
    return Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        _env_file=None,  # type: ignore[call-arg]
    )


def _persona(client: TestClient) -> str:
    return str(next(p["id"] for p in client.get("/api/personas").json() if p["name"] == "Nova"))


def test_persona_provenance_for_preset_voice(tmp_path: Path) -> None:
    app = create_app(_settings(tmp_path), voice=FakeVoice())  # type: ignore[arg-type]
    with TestClient(app) as client:
        persona_id = _persona(client)
        manifest = client.get(f"/api/personas/{persona_id}/provenance")
        assert manifest.status_code == 200
        body = manifest.json()
        assert body["label"] == "AI-generated content"
        assert body["app"]["name"] == "Avatar"
        assert body["persona"]["name"] == "Nova"
        assert body["photo"] == {"present": False, "sha256": None}
        assert body["voice"]["type"] == "preset"
        assert body["voice"]["consent"] is None
        assert body["memory"]["count"] == 0
        assert body["renders"] == {"total": 0, "ready": 0}
        assert body["audit"]["verified"] is True
        assert "lip_sync" in body["models"]
        assert body["tools"]["save_note"] == {"risk": "confirm", "approval_required": True}
        client.post(f"/api/personas/{persona_id}/memories", json={"content": "Likes tea"})
        refreshed = client.get(f"/api/personas/{persona_id}/provenance").json()
        assert refreshed["memory"]["count"] == 1
        assert refreshed["audit"]["tail_hash"]
        assert client.get("/api/personas/missing/provenance").status_code == 404


def test_voice_consent_vault_and_revocation_cleanup(tmp_path: Path) -> None:
    app = create_app(_settings(tmp_path), voice=FakeVoice())  # type: ignore[arg-type]
    with TestClient(app) as client:
        persona_id = _persona(client)
        no_consent = client.post(
            f"/api/personas/{persona_id}/voice",
            files={"voice_sample": ("sample.webm", b"voice-data", "audio/webm")},
            data={"consent": "false"},
        )
        assert no_consent.status_code == 400

        uploaded = client.post(
            f"/api/personas/{persona_id}/voice",
            files={"voice_sample": ("sample.webm", b"voice-data", "audio/webm")},
            data={"consent": "true"},
        )
        assert uploaded.status_code == 200
        assert uploaded.json()["voice_ready"] is True

        manifest = client.get(f"/api/personas/{persona_id}/provenance").json()
        voice = manifest["voice"]
        assert voice["type"] == "cloned"
        assert voice["consent"]["active"] is True
        assert voice["consent"]["scopes"] == ["tts", "lipsync", "presenter"]
        assert "own voice or I have explicit permission" in voice["consent"]["subject_attestation"]
        assert len(voice["consent"]["evidence_hash"]) == 64
        assert len(voice["sample_sha256"]) == 64
        assert voice["sample_sha256"] == voice["sample_sha256"].strip()

        # Give the persona a photo and a rendered presenter clip + share link.
        png = b"\x89PNG\r\n\x1a\n" + b"0" * 16
        assert (
            client.post(
                f"/api/personas/{persona_id}/photo",
                files={"photo": ("face.png", png, "image/png")},
            ).status_code
            == 200
        )
        job = client.post(
            "/api/presenter/jobs",
            json={"persona_id": persona_id, "title": "Clip", "script": "Hello from the clip."},
        ).json()
        deadline = time.time() + 5
        while time.time() < deadline:
            if client.get(f"/api/presenter/jobs/{job['id']}").json()["status"] == "ready":
                break
            time.sleep(0.05)
        share = client.post(
            "/api/shares", json={"resource_type": "render", "resource_id": job["id"]}
        ).json()
        clip_manifest = client.get(f"/api/presenter/jobs/{job['id']}/provenance").json()
        assert clip_manifest["render"]["job_id"] == job["id"]
        assert clip_manifest["render"]["characters"] == len("Hello from the clip.")
        assert len(clip_manifest["render"]["script_sha256"]) == 64
        assert clip_manifest["photo"]["present"] is True
        assert len(clip_manifest["photo"]["sha256"]) == 64
        assert client.get("/api/presenter/jobs/missing/provenance").status_code == 404

        # Revoking the voice deletes the sample, renders and share links, and keeps evidence.
        revoked = client.delete(f"/api/personas/{persona_id}/voice")
        assert revoked.status_code == 204
        after = client.get(f"/api/personas/{persona_id}/provenance").json()
        assert after["voice"]["type"] == "preset"
        assert after["voice"]["consent"]["active"] is False
        assert after["voice"]["consent"]["revoked_at"] is not None
        assert after["voice"]["consent"]["evidence_hash"] == voice["consent"]["evidence_hash"]
        assert after["renders"]["total"] == 0
        assert not (tmp_path / "home" / "renders" / f"{job['id']}.mp4").exists()
        assert client.get(f"/api/presenter/jobs/{job['id']}").status_code == 404
        assert client.get(f"/api/share/{share['token']}").status_code == 404
        audit = client.get("/api/audit").json()
        events = [entry["event"] for entry in audit]
        assert "consent_granted" in events and "consent_revoked" in events
        revoked_event = next(entry for entry in audit if entry["event"] == "consent_revoked")
        assert revoked_event["renders_deleted"] == 1
        assert "voice-data" not in str(audit)

        app.state.render_queue.stop()  # type: ignore[attr-defined]
