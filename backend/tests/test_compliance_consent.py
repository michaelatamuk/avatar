from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.media import VOICE_ATTESTATION_TEXT


def _client(tmp_path: Path) -> TestClient:
    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        _env_file=None,  # type: ignore[call-arg]
    )
    return TestClient(create_app(settings))


def test_guardian_consent_and_emergency_contacts_are_local_and_validated(
    tmp_path: Path,
) -> None:
    client = _client(tmp_path)
    with client:
        initial = client.get("/api/wellbeing").json()
        assert initial["guardian_name"] == ""
        assert initial["guardian_contact"] == ""
        assert initial["emergency_contact"] == ""
        assert initial["guardian_consent"] is False

        missing = client.put(
            "/api/wellbeing/settings",
            json={"minor_mode": True, "guardian_consent": True},
        )
        assert missing.status_code == 422
        assert "guardian name and contact" in missing.json()["detail"].lower()

        saved = client.put(
            "/api/wellbeing/settings",
            json={
                "minor_mode": True,
                "guardian_name": "  Li Wei ",
                "guardian_contact": "+86 138 0000 0000",
                "emergency_contact": "12356",
                "guardian_consent": True,
            },
        )
        assert saved.status_code == 200, saved.text
        body = saved.json()
        assert body["minor_mode"] is True
        assert body["guardian_name"] == "Li Wei"
        assert body["guardian_contact"] == "+86 138 0000 0000"
        assert body["emergency_contact"] == "12356"
        assert body["guardian_consent"] is True
        assert client.get("/api/wellbeing").json()["guardian_contact"] == "+86 138 0000 0000"

        audit = client.get("/api/audit").json()
        event = next(
            entry
            for entry in audit
            if entry["event"] == "wellbeing_settings_updated"
            and entry.get("guardian_consent") is True
        )
        assert event["has_guardian_contact"] is True
        assert event["has_emergency_contact"] is True
        assert "guardian_contact" not in event
        assert "guardian_name" not in event
        assert "emergency_contact" not in event

        # Partial updates ignore unrelated contact fields and clearing works.
        partial = client.put("/api/wellbeing/settings", json={"daily_minutes": 45})
        assert partial.status_code == 200
        assert partial.json()["guardian_name"] == "Li Wei"
        assert partial.json()["daily_minutes"] == 45
        cleared = client.put(
            "/api/wellbeing/settings",
            json={
                "guardian_name": "",
                "guardian_contact": "",
                "emergency_contact": "",
                "guardian_consent": False,
            },
        )
        assert cleared.status_code == 200
        assert cleared.json()["guardian_name"] == ""
        assert cleared.json()["guardian_contact"] == ""
        assert cleared.json()["emergency_contact"] == ""
        assert cleared.json()["guardian_consent"] is False


def test_voice_consent_attestation_is_bilingual_and_no_training() -> None:
    assert "own voice or I have explicit permission" in VOICE_ATTESTATION_TEXT
    assert "not be used to train models" in VOICE_ATTESTATION_TEXT
    assert "我确认" in VOICE_ATTESTATION_TEXT
    assert "不会用于模型训练" in VOICE_ATTESTATION_TEXT
    assert "同意将该声音用于克隆与语音合成" in VOICE_ATTESTATION_TEXT
