from __future__ import annotations

from typing import Any

from fastapi.testclient import TestClient

from avatar.services.coach import SCENARIOS, parse_scorecard
from avatar.services.llm import ChatMessage


class ScriptedLLM:
    name = "scripted"
    model = "scripted"
    is_mock = False

    def __init__(self, reply: str) -> None:
        self.reply = reply
        self.calls: list[list[ChatMessage]] = []

    def complete(self, messages: list[ChatMessage]) -> str:
        self.calls.append(messages)
        return self.reply


def _coach_persona(client: TestClient) -> str:
    personas = client.get("/api/personas").json()
    coach = next((p for p in personas if p["mode"] == "coach"), None)
    if coach is None:
        coach = client.post(
            "/api/personas", json={"name": "Coach", "mode": "coach", "language": "en"}
        ).json()
    return str(coach["id"])


def test_coach_scenarios_and_session_lifecycle(client: TestClient) -> None:
    scenarios = client.get("/api/coach/scenarios").json()
    ids = {item["id"] for item in scenarios}
    assert {
        "language-cafe",
        "language-directions",
        "interview",
        "hard-conversation",
        "presentation",
    } <= ids
    for item in scenarios:
        assert item["rubric"] and item["description"] and item["title"]

    persona_id = _coach_persona(client)
    talk_only = client.post(
        "/api/personas",
        json={
            "name": "Talk only companion",
            "mode": "companion",
            "enabled_jobs": ["talk"],
            "language": "en",
        },
    ).json()
    refused = client.post(
        "/api/coach/sessions", json={"persona_id": talk_only["id"], "scenario_id": "interview"}
    )
    assert refused.status_code == 400
    assert "Enable Practice" in refused.json()["detail"]

    # Any persona with Practice capability can run a scenario, whatever its legacy mode is.
    other = client.get("/api/personas").json()
    companion = next(p for p in other if p["mode"] != "coach" and "practice" in p["enabled_jobs"])
    allowed = client.post(
        "/api/coach/sessions", json={"persona_id": companion["id"], "scenario_id": "interview"}
    )
    assert allowed.status_code == 201

    started = client.post(
        "/api/coach/sessions", json={"persona_id": persona_id, "scenario_id": "interview"}
    )
    assert started.status_code == 201
    body = started.json()
    assert body["session"]["scenario"]["id"] == "interview"
    assert body["conversation"]["persona_id"] == persona_id
    assert body["assistant_message"]["role"] == "assistant"
    assert "tell me a little about yourself" in body["assistant_message"]["content"]
    conversation_id = body["conversation"]["id"]

    feedback_early = client.post(f"/api/coach/conversations/{conversation_id}/feedback")
    assert feedback_early.status_code == 400

    reply = client.post(
        f"/api/conversations/{conversation_id}/messages",
        json={"content": "I am a backend engineer with five years of Python experience."},
    )
    assert reply.status_code == 200

    # The mock LLM returns non-JSON, so feedback falls back to a deterministic rubric scorecard.
    feedback = client.post(f"/api/coach/conversations/{conversation_id}/feedback")
    assert feedback.status_code == 200
    scorecard = feedback.json()
    assert scorecard["scenario_id"] == "interview"
    assert [item["criterion"] for item in scorecard["scores"]] == [
        label for label, _ in SCENARIOS["interview"].rubric
    ]
    assert all(1 <= item["score"] <= 5 for item in scorecard["scores"])
    assert scorecard["overall"] >= 1
    assert scorecard["next_drill"]
    assert scorecard["created_at"]

    sessions = client.get(f"/api/coach/sessions?persona_id={persona_id}").json()
    assert sessions[0]["conversation_id"] == conversation_id
    assert sessions[0]["scorecard"]["overall"] == scorecard["overall"]

    restarted = client.post(
        "/api/coach/sessions",
        json={
            "persona_id": persona_id,
            "scenario_id": "presentation",
            "conversation_id": conversation_id,
        },
    )
    assert restarted.status_code == 201
    assert restarted.json()["session"]["scenario"]["id"] == "presentation"
    assert restarted.json()["session"]["scorecard"] is None


def test_coach_feedback_uses_llm_scorecard_and_rejects_bad_json(client: TestClient) -> None:
    persona_id = _coach_persona(client)
    started = client.post(
        "/api/coach/sessions", json={"persona_id": persona_id, "scenario_id": "language-cafe"}
    ).json()
    conversation_id = started["conversation"]["id"]
    client.post(
        f"/api/conversations/{conversation_id}/messages",
        json={"content": "Bonjour, je voudrais un café au lait, s'il vous plaît."},
    )
    llm = ScriptedLLM(
        "```json\n"
        '{"scores": [{"criterion": "Clarity", "score": 4, "evidence": "un café au lait"}, '
        '{"criterion": "Vocabulary", "score": 5, "evidence": "voudrais"}, '
        '{"criterion": "Natural phrasing", "score": 4, "evidence": "s\'il vous plaît"}, '
        '{"criterion": "Confidence", "score": 3, "evidence": "short answer"}], '
        '"overall": 4, "strengths": ["polite"], "improvements": ["ask a question"], '
        '"next_drill": "Order two items."}\n```'
    )
    client.app.state.llm = llm  # type: ignore[attr-defined]
    feedback = client.post(f"/api/coach/conversations/{conversation_id}/feedback")
    assert feedback.status_code == 200
    body = feedback.json()
    assert body["overall"] == 4
    assert body["scores"][0]["criterion"] == "Clarity"
    assert body["scores"][1]["score"] == 5
    assert body["strengths"] == ["polite"]
    assert llm.calls
    system_prompt = llm.calls[0][0].content
    assert "language-cafe" not in system_prompt  # prompt uses scenario title, not internal id
    assert "Order at a café" in system_prompt
    assert "Bonjour" in llm.calls[0][1].content

    llm.reply = "not json at all"
    fallback = client.post(f"/api/coach/conversations/{conversation_id}/feedback").json()
    assert fallback["overall"] == 3
    assert len(fallback["scores"]) == 4


def test_parse_scorecard_handles_missing_and_out_of_range_values() -> None:
    scenario = SCENARIOS["interview"]
    parsed = parse_scorecard(
        '{"scores": [{"criterion": "Structure", "score": 99, "evidence": "x"}], '
        '"overall": -4, "strengths": "bad", "improvements": ["a", "b", "c", "d"]}',
        scenario,
    )
    assert parsed is not None
    assert parsed["overall"] == 1
    assert parsed["scores"][0]["score"] == 5
    assert len(parsed["scores"]) == 4
    assert len(parsed["improvements"]) == 3
    assert parse_scorecard("no braces", scenario) is None
    assert parse_scorecard('{"scores": []}', scenario) is None


def test_chat_uses_active_coach_scenario_prompt(client: TestClient) -> None:
    persona_id = _coach_persona(client)
    started = client.post(
        "/api/coach/sessions", json={"persona_id": persona_id, "scenario_id": "hard-conversation"}
    ).json()
    conversation_id = started["conversation"]["id"]
    llm = ScriptedLLM("Okay, tell me more.")
    client.app.state.llm = llm  # type: ignore[attr-defined]
    sent = client.post(
        f"/api/conversations/{conversation_id}/messages",
        json={"content": "I want to talk about the deadlines."},
    )
    assert sent.status_code == 200
    assert sent.json()["assistant_message"]["content"] == "Okay, tell me more."
    system_prompt: Any = llm.calls[0][0].content
    assert "Active practice scenario — A hard conversation" in system_prompt
    assert "missed two deadlines" in system_prompt
