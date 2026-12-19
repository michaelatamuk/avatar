from __future__ import annotations

import time
from datetime import datetime, timedelta
from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.llm import ChatMessage
from avatar.services.wellbeing import (
    BASE_WELLBEING_ADDENDUM,
    MINOR_MODE_ADDENDUM,
    WellbeingSettings,
    in_quiet_hours,
)


class CaptureLLM:
    name = "fake"
    model = "fake"
    is_mock = False

    def __init__(self) -> None:
        self.calls: list[list[ChatMessage]] = []

    def complete(self, messages: list[ChatMessage]) -> str:
        self.calls.append(messages)
        return "Okay from the fake model."


def _settings(tmp_path: Path) -> Settings:
    return Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        auto_memory=False,
        _env_file=None,  # type: ignore[call-arg]
    )


def _client(tmp_path: Path) -> tuple[TestClient, CaptureLLM]:
    app = create_app(_settings(tmp_path))
    llm = CaptureLLM()
    app.state.llm = llm
    return TestClient(app), llm


def _persona(client: TestClient, name: str = "Nova") -> dict[str, object]:
    return next(p for p in client.get("/api/personas").json() if p["name"] == name)


def test_quiet_hours_helper_handles_day_overnight_and_disabled() -> None:
    overnight = WellbeingSettings(quiet_start="22:00", quiet_end="07:00")
    assert in_quiet_hours(overnight, datetime(2026, 12, 19, 23, 30)) is True
    assert in_quiet_hours(overnight, datetime(2026, 12, 19, 2, 0)) is True
    assert in_quiet_hours(overnight, datetime(2026, 12, 19, 7, 0)) is False
    assert in_quiet_hours(overnight, datetime(2026, 12, 19, 12, 0)) is False

    daytime = WellbeingSettings(quiet_start="09:00", quiet_end="17:00")
    assert in_quiet_hours(daytime, datetime(2026, 12, 19, 10, 0)) is True
    assert in_quiet_hours(daytime, datetime(2026, 12, 19, 18, 0)) is False

    assert in_quiet_hours(WellbeingSettings(), datetime(2026, 12, 19, 23, 0)) is False
    assert (
        in_quiet_hours(
            WellbeingSettings(quiet_start="10:00", quiet_end="10:00"),
            datetime(2026, 12, 19, 10, 0),
        )
        is False
    )


def test_wellbeing_settings_api_validation_and_audit(tmp_path: Path) -> None:
    client, _llm = _client(tmp_path)
    with client:
        initial = client.get("/api/wellbeing")
        assert initial.status_code == 200
        assert initial.json() == {
            "minor_mode": False,
            "daily_minutes": 0,
            "quiet_hours_start": "",
            "quiet_hours_end": "",
            "quiet_hours_active": False,
            "guardian_name": "",
            "guardian_contact": "",
            "emergency_contact": "",
            "guardian_consent": False,
            "clear_speech_mode": False,
        }

        for bad in (
            {"daily_minutes": 601},
            {"daily_minutes": -1},
            {"quiet_start": "22:00"},
            {"quiet_start": "9:00", "quiet_end": "07:00"},
            {"quiet_start": "22:00", "quiet_end": "22:00"},
        ):
            response = client.put("/api/wellbeing/settings", json=bad)
            assert response.status_code == 422, bad

        now = datetime.now()
        start = (now - timedelta(hours=1)).strftime("%H:%M")
        end = (now + timedelta(hours=1)).strftime("%H:%M")
        updated = client.put(
            "/api/wellbeing/settings",
            json={
                "minor_mode": True,
                "daily_minutes": 60,
                "quiet_start": start,
                "quiet_end": end,
            },
        )
        assert updated.status_code == 200
        body = updated.json()
        assert body["minor_mode"] is True
        assert body["daily_minutes"] == 60
        assert body["quiet_hours_start"] == start
        assert body["quiet_hours_end"] == end
        assert body["quiet_hours_active"] is True

        cleared = client.put("/api/wellbeing/settings", json={"quiet_start": "", "quiet_end": ""})
        assert cleared.status_code == 200
        assert cleared.json()["quiet_hours_start"] == ""
        assert cleared.json()["quiet_hours_active"] is False

        audit = client.get("/api/audit").json()
        event = next(
            entry
            for entry in audit
            if entry["event"] == "wellbeing_settings_updated" and entry.get("quiet_hours") is True
        )
        assert event["minor_mode"] is True
        assert event["daily_minutes"] == 60
        assert event["quiet_hours"] is True


def test_minor_mode_blocks_companion_chat_personas_live_embed_and_voice_clone(
    tmp_path: Path,
) -> None:
    client, llm = _client(tmp_path)
    with client:
        nova = _persona(client, "Nova")
        assert client.put("/api/wellbeing/settings", json={"minor_mode": True}).status_code == 200
        conversation = client.post("/api/conversations", json={"persona_id": nova["id"]}).json()
        blocked = client.post(
            f"/api/conversations/{conversation['id']}/messages",
            json={"content": "Hello"},
        )
        assert blocked.status_code == 403
        assert "minor mode" in blocked.json()["detail"].lower()
        assert llm.calls == []

        new_companion = client.post(
            "/api/personas", json={"name": "Not allowed", "mode": "companion"}
        )
        assert new_companion.status_code == 403
        coach = client.post("/api/personas", json={"name": "Study coach", "mode": "coach"})
        assert coach.status_code == 201
        coach_id = coach.json()["id"]
        to_companion = client.patch(f"/api/personas/{coach_id}", json={"mode": "companion"})
        assert to_companion.status_code == 403

        # Coach mode still works in minor mode and gets the age-appropriate addendum.
        coach_conversation = client.post("/api/conversations", json={"persona_id": coach_id}).json()
        allowed = client.post(
            f"/api/conversations/{coach_conversation['id']}/messages",
            json={"content": "Help me practise for an interview."},
        )
        assert allowed.status_code == 200
        system_prompt = llm.calls[-1][0].content
        assert BASE_WELLBEING_ADDENDUM in system_prompt
        assert MINOR_MODE_ADDENDUM in system_prompt

        # Voice cloning is disabled in minor mode (403 before any consent/worker work).
        voice = client.post(
            f"/api/personas/{coach_id}/voice",
            files={"voice_sample": ("sample.webm", b"voice-data", "audio/webm")},
            data={"consent": "true"},
        )
        assert voice.status_code == 403
        assert "voice cloning" in voice.json()["detail"].lower()

        channel = client.post(
            "/api/channels", json={"persona_id": nova["id"], "name": "Minor site"}
        ).json()
        embed = client.post(f"/api/embed/{channel['token']}/chat", json={"message": "Hello"})
        assert embed.status_code == 403
        assert "minor mode" in embed.json()["detail"].lower()

        with client.websocket_connect(f"/api/conversations/{conversation['id']}/live") as ws:
            event = ws.receive_json()
            assert event["type"] == "error"
            assert "minor mode" in event["detail"].lower()

        audit = client.get("/api/audit").json()
        blocked_actions = {
            entry["action"] for entry in audit if entry["event"] == "wellbeing_blocked"
        }
        assert {
            "chat",
            "persona_create",
            "persona_mode_update",
            "voice_clone",
            "embed_chat",
            "live_call",
        } <= blocked_actions

        # Turning minor mode off restores companion chat without the minor addendum.
        assert client.put("/api/wellbeing/settings", json={"minor_mode": False}).status_code == 200
        restored = client.post(
            f"/api/conversations/{conversation['id']}/messages",
            json={"content": "Hello again"},
        )
        assert restored.status_code == 200
        restored_prompt = llm.calls[-1][0].content
        assert BASE_WELLBEING_ADDENDUM in restored_prompt
        assert MINOR_MODE_ADDENDUM not in restored_prompt


def test_quiet_hours_suppress_task_notifications_until_cleared(tmp_path: Path) -> None:
    client, _llm = _client(tmp_path)
    with client:
        persona_id = _persona(client)["id"]
        due = (datetime.now().astimezone() - timedelta(seconds=1)).isoformat()
        created = client.post(
            "/api/tasks",
            json={"title": "Quiet reminder", "due_at": due, "persona_id": persona_id},
        )
        assert created.status_code == 201
        now = datetime.now()
        start = (now - timedelta(hours=1)).strftime("%H:%M")
        end = (now + timedelta(hours=1)).strftime("%H:%M")
        assert (
            client.put(
                "/api/wellbeing/settings",
                json={"quiet_start": start, "quiet_end": end},
            ).status_code
            == 200
        )
        deadline = time.time() + 2
        task = created.json()
        while time.time() < deadline:
            tasks = client.get(f"/api/tasks?persona_id={persona_id}").json()
            task = next(item for item in tasks if item["id"] == created.json()["id"])
            if task["status"] == "done":
                break
            time.sleep(0.05)
        assert task["status"] == "done"
        assert client.get("/api/tasks/notifications").json() == []

        assert (
            client.put(
                "/api/wellbeing/settings", json={"quiet_start": "", "quiet_end": ""}
            ).status_code
            == 200
        )
        notifications = client.get("/api/tasks/notifications").json()
        assert [item["id"] for item in notifications] == [created.json()["id"]]
