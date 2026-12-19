from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.models import ConversationSummary


def test_get_conversation_summary_empty_and_stored(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    app = create_app(settings)
    with TestClient(app) as client:
        persona = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        conversation = client.post("/api/conversations", json={"persona_id": persona["id"]}).json()
        cid = conversation["id"]
        empty = client.get(f"/api/conversations/{cid}/summary")
        assert empty.status_code == 200
        assert empty.json() == {
            "conversation_id": cid,
            "summary": "",
            "message_count": 0,
            "updated_at": None,
        }
        with app.state.session_factory() as session:
            session.add(
                ConversationSummary(
                    conversation_id=cid,
                    summary="They discussed solar panels.",
                    message_count=6,
                )
            )
            session.commit()
        stored = client.get(f"/api/conversations/{cid}/summary").json()
        assert stored["summary"] == "They discussed solar panels."
        assert stored["message_count"] == 6
        assert stored["updated_at"]
        assert client.get("/api/conversations/missing/summary").status_code == 404
