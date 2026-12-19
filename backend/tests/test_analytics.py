from __future__ import annotations

import csv
import io
import time
from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.models import AnalyticsEvent
from avatar.services.llm import ChatMessage


class AnalyticsLLM:
    name = "fake"
    model = "fake"
    is_mock = False

    def __init__(self) -> None:
        self.calls = 0

    def complete(self, messages: list[ChatMessage]) -> str:
        self.calls += 1
        return "Noted for the analytics test."


def _settings(tmp_path: Path) -> Settings:
    return Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        auto_memory=False,
        _env_file=None,  # type: ignore[call-arg]
    )


def _client(tmp_path: Path) -> tuple[TestClient, AnalyticsLLM]:
    app = create_app(_settings(tmp_path))
    llm = AnalyticsLLM()
    app.state.llm = llm
    return TestClient(app), llm


def _persona(client: TestClient, name: str = "Nova") -> str:
    return str(next(p["id"] for p in client.get("/api/personas").json() if p["name"] == name))


def _conversation_and_share(client: TestClient, persona_id: str) -> tuple[str, str]:
    conversation = client.post("/api/conversations", json={"persona_id": persona_id}).json()
    share = client.post(
        "/api/shares", json={"resource_type": "conversation", "resource_id": conversation["id"]}
    ).json()
    return str(conversation["id"]), str(share["token"])


def test_analytics_disabled_by_default_records_nothing(tmp_path: Path) -> None:
    client, llm = _client(tmp_path)
    with client:
        persona_id = _persona(client)
        summary = client.get("/api/analytics/summary").json()
        assert summary["enabled"] is False
        assert summary["total_events"] == 0
        assert summary["top_questions"] == []
        assert summary["by_persona"] == []

        _conv_id, token = _conversation_and_share(client, persona_id)
        assert client.get(f"/api/share/{token}").status_code == 200
        channel = client.post(
            "/api/channels", json={"persona_id": persona_id, "name": "Analytics site"}
        ).json()
        assert client.get(f"/api/embed/{channel['token']}/config").status_code == 200
        assert (
            client.post(
                f"/api/embed/{channel['token']}/chat",
                json={"message": "What are your hours?"},
            ).status_code
            == 200
        )
        assert llm.calls == 1
        summary = client.get("/api/analytics/summary").json()
        assert summary["enabled"] is False
        assert summary["total_events"] == 0
        session_factory = client.app.state.session_factory  # type: ignore[attr-defined]
        with session_factory() as db:
            assert db.query(AnalyticsEvent).count() == 0
        csv_response = client.get("/api/analytics/export.csv")
        assert csv_response.status_code == 200
        rows = list(csv.reader(io.StringIO(csv_response.text)))
        assert rows[0][0] == "timestamp" and rows[0][1] == "event"
        assert len(rows) == 1


def test_analytics_enabled_records_summary_csv_live_calls_and_clear(tmp_path: Path) -> None:
    client, _llm = _client(tmp_path)
    with client:
        persona_id = _persona(client)
        enabled = client.put("/api/analytics/settings", json={"enabled": True})
        assert enabled.status_code == 200
        assert enabled.json() == {"enabled": True}

        conv_id, token = _conversation_and_share(client, persona_id)
        assert client.get(f"/api/share/{token}").status_code == 200
        assert client.get(f"/api/share/{token}").status_code == 200
        channel = client.post(
            "/api/channels", json={"persona_id": persona_id, "name": "Analytics site"}
        ).json()
        assert client.get(f"/api/embed/{channel['token']}/config").status_code == 200
        assert client.get(f"/api/embed/{channel['token']}/config").status_code == 200
        for question in (
            "What are your hours?",
            "What are your hours?",
            "Where are you located?",
            "=SUM(A1:A2)",
        ):
            chat = client.post(f"/api/embed/{channel['token']}/chat", json={"message": question})
            assert chat.status_code == 200

        # Live call duration is recorded when the WebSocket closes.
        call_conv = client.post("/api/conversations", json={"persona_id": persona_id}).json()["id"]
        with client.websocket_connect(f"/api/conversations/{conv_id}/live") as ws:
            assert ws.receive_json() == {"type": "state", "state": "listening"}
            time.sleep(0.05)
        deadline = time.time() + 3
        summary: dict[str, object] = {}
        while time.time() < deadline:
            summary = client.get("/api/analytics/summary").json()
            if summary["live_calls"] == 1:  # type: ignore[index]
                break
            time.sleep(0.05)
        assert summary["enabled"] is True
        assert summary["share_views"] == 2
        assert summary["embed_opens"] == 2
        assert summary["embed_messages"] == 4
        assert summary["live_calls"] == 1
        assert float(summary["call_seconds"]) > 0  # type: ignore[arg-type]
        top = summary["top_questions"]
        assert isinstance(top, list) and top[0] == {"question": "What are your hours?", "count": 2}
        by_persona = summary["by_persona"]
        assert isinstance(by_persona, list) and len(by_persona) == 1
        entry = by_persona[0]
        assert entry["persona_name"] == "Nova"
        assert entry["share_views"] == 2
        assert entry["embed_opens"] == 2
        assert entry["embed_messages"] == 4
        assert entry["live_calls"] == 1
        assert call_conv != conv_id

        csv_response = client.get("/api/analytics/export.csv")
        assert csv_response.status_code == 200
        assert csv_response.headers["content-type"].startswith("text/csv")
        assert "attachment" in csv_response.headers["content-disposition"]
        rows = list(csv.reader(io.StringIO(csv_response.text)))
        events = [row[1] for row in rows[1:]]
        assert "share_view" in events
        assert "embed_open" in events
        assert "embed_message" in events
        assert "live_call" in events
        assert any("What are your hours?" in row[7] for row in rows[1:])
        # Spreadsheet formula injection is neutralised in exported questions.
        assert any(row[7] == "'=SUM(A1:A2)" for row in rows[1:])

        audit = client.get("/api/audit").json()
        assert any(entry["event"] == "analytics_toggled" for entry in audit)

        cleared = client.delete("/api/analytics/events")
        assert cleared.status_code == 200
        assert cleared.json()["deleted"] >= 5
        after = client.get("/api/analytics/summary").json()
        assert after["total_events"] == 0
        assert after["top_questions"] == []
        assert after["by_persona"] == []
        assert len(list(csv.reader(io.StringIO(client.get("/api/analytics/export.csv").text)))) == 1
        audit = client.get("/api/audit").json()
        assert any(entry["event"] == "analytics_cleared" for entry in audit)

        # Turning analytics off stops recording again.
        assert client.put("/api/analytics/settings", json={"enabled": False}).json() == {
            "enabled": False
        }
        assert client.get(f"/api/share/{token}").status_code == 200
        assert client.get("/api/analytics/summary").json()["total_events"] == 0


def test_analytics_cleanup_on_persona_channel_and_forget(tmp_path: Path) -> None:
    client, _llm = _client(tmp_path)
    with client:
        assert client.put("/api/analytics/settings", json={"enabled": True}).status_code == 200
        temp = client.post(
            "/api/personas", json={"name": "Analytics temp", "mode": "companion"}
        ).json()["id"]
        conv_id, token = _conversation_and_share(client, temp)
        assert client.get(f"/api/share/{token}").status_code == 200
        channel = client.post(
            "/api/channels", json={"persona_id": temp, "name": "Temp site"}
        ).json()
        assert client.get(f"/api/embed/{channel['token']}/config").status_code == 200
        assert (
            client.post(
                f"/api/embed/{channel['token']}/chat", json={"message": "Temp question"}
            ).status_code
            == 200
        )
        assert client.get("/api/analytics/summary").json()["total_events"] == 3

        # Deleting the channel removes its embed events.
        assert client.delete(f"/api/channels/{channel['id']}").status_code == 204
        remaining = client.get("/api/analytics/summary").json()
        assert remaining["embed_opens"] == 0
        assert remaining["embed_messages"] == 0
        assert remaining["share_views"] == 1

        # Forgetting conversations removes their share view events.
        receipt = client.post(f"/api/personas/{temp}/forget", json={"scopes": ["conversations"]})
        assert receipt.status_code == 200
        after_forget = client.get("/api/analytics/summary").json()
        assert after_forget["total_events"] == 0

        # Recreate events, then delete the persona: everything tied to it is removed.
        conv2 = client.post("/api/conversations", json={"persona_id": temp}).json()
        share2 = client.post(
            "/api/shares", json={"resource_type": "conversation", "resource_id": conv2["id"]}
        ).json()
        assert client.get(f"/api/share/{share2['token']}").status_code == 200
        assert client.get("/api/analytics/summary").json()["share_views"] == 1
        assert client.delete(f"/api/personas/{temp}").status_code == 204
        assert client.get("/api/analytics/summary").json()["total_events"] == 0
