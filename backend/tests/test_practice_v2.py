from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def _client(tmp_path: Path) -> TestClient:
    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        auto_memory=False,
        _env_file=None,  # type: ignore[call-arg]
    )
    return TestClient(create_app(settings))


def _vera(client: TestClient) -> str:
    return str(next(p["id"] for p in client.get("/api/personas").json() if p["name"] == "Vera"))


def test_practice_plan_lifecycle_progress_and_next_drill(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        persona_id = _vera(client)
        created = client.post(
            "/api/coach/plans",
            json={
                "persona_id": persona_id,
                "goal_id": "interview",
                "label": "Job interview",
                "scenario_id": "interview",
                "topic": "Product trainer interview",
                "focus_areas": ["Thinking on the spot", "Giving examples"],
                "total_sessions": 7,
            },
        )
        assert created.status_code == 201, created.text
        plan = created.json()
        plan_id = plan["id"]
        assert plan["completed_count"] == 0
        assert plan["focus_areas"] == ["Thinking on the spot", "Giving examples"]
        assert plan["status"] == "active"

        started = client.post(
            "/api/coach/sessions",
            json={"persona_id": persona_id, "scenario_id": "interview", "plan_id": plan_id},
        )
        assert started.status_code == 201, started.text
        session = started.json()["session"]
        conversation_id = started.json()["conversation"]["id"]
        assert session["plan_id"] == plan_id

        reply = client.post(
            f"/api/conversations/{conversation_id}/messages",
            json={
                "content": "I led a migration and measured the rollout.",
                "workspace": "practice",
            },
        )
        assert reply.status_code == 200
        feedback = client.post(f"/api/coach/conversations/{conversation_id}/feedback")
        assert feedback.status_code == 200
        scorecard = feedback.json()
        assert scorecard["next_drill"]

        updated = client.get(f"/api/coach/plans/{plan_id}").json()
        assert updated["completed_session_ids"] == [conversation_id]
        assert updated["completed_count"] == 1
        assert updated["next_drill"] == scorecard["next_drill"]

        progress = client.get(f"/api/coach/plans/{plan_id}/progress").json()
        assert progress["completed_sessions"] == 1
        assert progress["completion_rate"] > 0
        assert progress["next_drill"] == scorecard["next_drill"]
        assert progress["criteria_trend"]
        for scores in progress["criteria_trend"].values():
            assert scores[0]["conversation_id"] == conversation_id
            assert 1 <= scores[0]["score"] <= 5

        confided = client.post(f"/api/coach/plans/{plan_id}/confidence", json={"confidence": 4})
        assert confided.status_code == 200
        assert confided.json()["confidence"] == 4
        assert confided.json()["plan"]["confidence"] == 4

        patched = client.patch(
            f"/api/coach/plans/{plan_id}",
            json={
                "reflection": "Lead with the result next time.",
                "focus_areas": ["Getting to the point"],
            },
        )
        assert patched.status_code == 200
        assert patched.json()["reflection"] == "Lead with the result next time."
        assert patched.json()["focus_areas"] == ["Getting to the point"]

        listed = client.get(f"/api/coach/plans?persona_id={persona_id}").json()
        assert any(item["id"] == plan_id for item in listed)

        # Creating a new plan archives the previous active one.
        second = client.post(
            "/api/coach/plans",
            json={
                "persona_id": persona_id,
                "goal_id": "presentation",
                "label": "Pitch rehearsal",
                "scenario_id": "presentation",
            },
        )
        assert second.status_code == 201
        assert second.json()["total_sessions"] == 7
        old = client.get(f"/api/coach/plans/{plan_id}").json()
        assert old["status"] == "archived"

        assert client.delete(f"/api/coach/plans/{second.json()['id']}").status_code == 204


def test_practice_plan_validation_and_persona_matching(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        vera = _vera(client)
        atlas = str(next(p["id"] for p in client.get("/api/personas").json() if p["name"] == "Atlas"))
        plan = client.post(
            "/api/coach/plans",
            json={
                "persona_id": vera,
                "goal_id": "interview",
                "label": "Interview",
                "scenario_id": "interview",
            },
        ).json()
        refused = client.post(
            "/api/coach/sessions",
            json={"persona_id": atlas, "scenario_id": "interview", "plan_id": plan["id"]},
        )
        assert refused.status_code == 400
        assert "Practice" in refused.json()["detail"] or "another persona" in refused.json()["detail"]

        talk_only = client.post(
            "/api/personas",
            json={"name": "Talk only", "mode": "companion", "enabled_jobs": ["talk"]},
        ).json()
        blocked = client.post(
            "/api/coach/plans",
            json={
                "persona_id": talk_only["id"],
                "goal_id": "interview",
                "label": "X",
                "scenario_id": "interview",
            },
        )
        assert blocked.status_code == 400
        assert "Enable Practice" in blocked.json()["detail"]

        bad_confidence = client.post(f"/api/coach/plans/{plan['id']}/confidence", json={"confidence": 9})
        assert bad_confidence.status_code == 422
        assert client.get("/api/coach/plans/missing").status_code == 404
