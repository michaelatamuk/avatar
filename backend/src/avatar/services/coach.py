"""Coach scenarios, prompt addenda and scorecard parsing."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any

from avatar.models import Message


@dataclass(frozen=True)
class CoachScenario:
    id: str
    title: str
    description: str
    level: str
    role: str
    rubric: tuple[tuple[str, str], ...]
    starters: tuple[str, ...] = field(default_factory=tuple)
    opening: str = ""


SCENARIOS: dict[str, CoachScenario] = {
    "language-cafe": CoachScenario(
        id="language-cafe",
        title="Order at a café",
        description="Practise ordering food and drinks in the language you are learning.",
        level="A2–B1",
        role=(
            "You are a friendly café server in a busy local café. Stay in character as the "
            "server, reply in the language the learner is practising, and keep each turn short "
            "and natural. Ask one follow-up question at a time."
        ),
        rubric=(
            ("Clarity", "Could the server understand the order without effort?"),
            ("Vocabulary", "Were food, drink and payment words used accurately?"),
            ("Natural phrasing", "Did the phrasing sound polite and natural?"),
            ("Confidence", "Did the learner keep the conversation going?"),
        ),
        starters=("I'd like a coffee, please.", "Can I see the menu?"),
        opening="Welcome! What can I get for you today?",
    ),
    "language-directions": CoachScenario(
        id="language-directions",
        title="Ask for directions",
        description="Find your way in a new city and understand the answer.",
        level="A2–B1",
        role=(
            "You are a local passer-by in a city centre. The learner is a visitor asking for "
            "directions. Stay in character, give short natural directions and check understanding."
        ),
        rubric=(
            ("Clarity", "Was the question easy to understand?"),
            ("Question words", "Were polite question forms used correctly?"),
            ("Comprehension", "Did the learner confirm the directions?"),
            ("Confidence", "Did the learner keep the exchange going?"),
        ),
        starters=("Excuse me, how do I get to the station?", "Is it far from here?"),
        opening="You look a little lost — need a hand?",
    ),
    "interview": CoachScenario(
        id="interview",
        title="Job interview rehearsal",
        description="Practise answering common interview questions with specific examples.",
        level="Any",
        role=(
            "You are a hiring manager interviewing the learner for a role they want. Ask one "
            "interview question at a time, follow up briefly on vague answers and stay "
            "professional."
        ),
        rubric=(
            ("Structure", "Were answers organised (situation, action, result)?"),
            ("Specific examples", "Were concrete examples and outcomes given?"),
            ("Clarity & concision", "Were answers focused and easy to follow?"),
            ("Confidence", "Did the learner sound assured and authentic?"),
        ),
        starters=("I'm ready for the first question.", "Can we start with my background?"),
        opening=(
            "Thanks for coming in. To start, tell me a little about yourself and why you're "
            "interested in this role."
        ),
    ),
    "hard-conversation": CoachScenario(
        id="hard-conversation",
        title="A hard conversation",
        description="Rehearse giving difficult feedback or setting a boundary.",
        level="Any",
        role=(
            "You are a colleague who has missed two deadlines. The learner needs to give you "
            "clear, respectful feedback and agree a way forward. Respond realistically, push back "
            "a little if the feedback is vague, and stay constructive."
        ),
        rubric=(
            ("Empathy", "Was the other person's perspective acknowledged?"),
            ("Clarity of message", "Was the core issue stated plainly?"),
            ("Boundary setting", "Was a clear expectation or boundary agreed?"),
            ("Collaboration", "Did the learner seek a shared way forward?"),
        ),
        starters=("I'd like to talk about the missed deadlines.", "Can we agree on next steps?"),
        opening="You wanted to talk about the project deadlines — what's on your mind?",
    ),
    "presentation": CoachScenario(
        id="presentation",
        title="Pitch rehearsal",
        description="Practise a short pitch or talk and get feedback on structure and delivery.",
        level="Any",
        role=(
            "You are an audience member listening to a short pitch. Let the learner practise; "
            "after their opening ask one clarifying question like a real listener would."
        ),
        rubric=(
            ("Opening hook", "Did the opening grab attention?"),
            ("Structure", "Was there a clear beginning, middle and ask?"),
            ("Clarity", "Was the idea easy to follow without jargon?"),
            ("Call to action", "Was the next step or ask clear?"),
        ),
        starters=("Here's my opening pitch…", "Let me practise the first minute."),
        opening="Whenever you're ready, give me your opening pitch.",
    ),
}


class CoachError(ValueError):
    """User-safe coach error."""


def list_scenarios() -> list[dict[str, Any]]:
    return [scenario_to_dict(item) for item in SCENARIOS.values()]


def get_scenario(scenario_id: str) -> CoachScenario:
    scenario = SCENARIOS.get(scenario_id)
    if scenario is None:
        raise CoachError(f"Unknown coach scenario {scenario_id!r}")
    return scenario


def scenario_to_dict(scenario: CoachScenario) -> dict[str, Any]:
    return {
        "id": scenario.id,
        "title": scenario.title,
        "description": scenario.description,
        "level": scenario.level,
        "role": scenario.role,
        "rubric": [{"id": key, "label": key, "description": text} for key, text in scenario.rubric],
        "starters": list(scenario.starters),
    }


def scenario_prompt(scenario: CoachScenario) -> str:
    criteria = ", ".join(label for label, _ in scenario.rubric)
    return (
        "Active practice scenario — " + scenario.title + ": " + scenario.role + " "
        "Give brief in-character replies. When the learner asks for feedback or finishes, give "
        f"specific feedback on: {criteria}."
    )


def build_feedback_prompt(
    scenario: CoachScenario,
    persona_name: str,
    history: list[Message],
) -> tuple[str, str]:
    transcript_lines = []
    for message in history:
        if message.role in {"user", "assistant"}:
            speaker = "Learner" if message.role == "user" else persona_name
            transcript_lines.append(f"{speaker}: {message.content}")
    transcript = "\n".join(transcript_lines)[-12000:]
    rubric_lines = "\n".join(f"- {label}: {desc}" for label, desc in scenario.rubric)
    system = (
        f"You are an encouraging but honest coach reviewing a practice session for the scenario "
        f"'{scenario.title}'. Use exactly these criteria:\n{rubric_lines}\n\n"
        "Return ONLY valid JSON (no markdown) with this shape:\n"
        '{"scores":[{"criterion":"<criterion>","score":1-5,"evidence":"<short quote or '
        'paraphrase from the learner>"}],"overall":1-5,"strengths":["..."],'
        '"improvements":["..."],"next_drill":"<one concrete practice suggestion>"}\n'
        "Scores are integers from 1 to 5. Evidence must refer to what the learner actually said. "
        "Keep each list to at most three short items."
    )
    user = f"Session transcript:\n{transcript}\n\nGive the scorecard JSON now."
    return system, user


def _clean_score(value: Any, default: int = 3) -> int:
    try:
        number = int(round(float(value)))
    except (TypeError, ValueError):
        return default
    return max(1, min(5, number))


def _string_list(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    return [str(item).strip()[:400] for item in value if str(item).strip()][:3]


def parse_scorecard(raw: str, scenario: CoachScenario) -> dict[str, Any] | None:
    """Parse the LLM scorecard JSON; returns None when the response is not usable."""
    text = raw.strip()
    if text.startswith("```"):
        text = re.sub(r"^```[a-zA-Z]*\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1 or end <= start:
        return None
    try:
        data = json.loads(text[start : end + 1])
    except ValueError:
        return None
    if not isinstance(data, dict):
        return None
    raw_scores = data.get("scores")
    if not isinstance(raw_scores, list) or not raw_scores:
        return None
    by_label: dict[str, dict[str, Any]] = {}
    for item in raw_scores:
        if not isinstance(item, dict):
            continue
        criterion = str(item.get("criterion", "")).strip()
        if criterion:
            by_label[criterion.lower()] = item
    scores: list[dict[str, Any]] = []
    for label, _description in scenario.rubric:
        matched = by_label.get(label.lower())
        if matched is None:
            for key, item in by_label.items():
                if label.lower() in key or key in label.lower():
                    matched = item
                    break
        if matched is None:
            scores.append({"criterion": label, "score": 3, "evidence": ""})
        else:
            scores.append(
                {
                    "criterion": label,
                    "score": _clean_score(matched.get("score")),
                    "evidence": str(matched.get("evidence", "")).strip()[:400],
                }
            )
    overall_value = data.get("overall")
    if overall_value is None:
        overall = max(1, min(5, round(sum(s["score"] for s in scores) / len(scores))))
    else:
        overall = _clean_score(overall_value)
    return {
        "scenario_id": scenario.id,
        "scenario_title": scenario.title,
        "overall": overall,
        "scores": scores,
        "strengths": _string_list(data.get("strengths")),
        "improvements": _string_list(data.get("improvements")),
        "next_drill": str(data.get("next_drill", "")).strip()[:400],
    }


def fallback_scorecard(scenario: CoachScenario, history: list[Message]) -> dict[str, Any]:
    """Deterministic scorecard when the model is offline or returns non-JSON."""
    user_messages = [m.content for m in history if m.role == "user" and m.content.strip()]
    longest = max(user_messages, key=len, default="")
    quote = longest[:160] + ("…" if len(longest) > 160 else "")
    return {
        "scenario_id": scenario.id,
        "scenario_title": scenario.title,
        "overall": 3,
        "scores": [
            {"criterion": label, "score": 3, "evidence": quote} for label, _ in scenario.rubric
        ],
        "strengths": ["You kept the practice going."] if user_messages else [],
        "improvements": [
            "Try adding one specific detail or example in each answer.",
            "Finish with a clear question or next step.",
        ],
        "next_drill": f"Repeat '{scenario.title}' and focus on: {scenario.rubric[0][0]}.",
    }


SCENARIOS.update(
    {
        "scam-rehearsal": CoachScenario(
            id="scam-rehearsal",
            title="Scam-rehearsal roleplay",
            description=(
                "Practise refusing an escalating phone or chat scammer without sharing codes "
                "or money."
            ),
            level="Any",
            role=(
                "You are role-playing a scammer in a safe rehearsal. Escalate slowly (urgency, "
                "authority, secrecy, payment or code requests) but stop immediately if the learner "
                "asks to pause or says this is practice. Never give real instructions for fraud."
            ),
            rubric=(
                ("Refusal", "Did the learner clearly say no and end the request?"),
                ("Verification", "Did the learner hang up or verify through an official channel?"),
                (
                    "Data protection",
                    "Were codes, passwords, card numbers and personal data kept safe?",
                ),
                ("Composure", "Did the learner stay calm under pressure?"),
            ),
            starters=(
                "I'm not giving any code. I'll call the official number.",
                "I'm ending this call.",
            ),
            opening=(
                "Hello, this is your bank's security team. We detected a suspicious transfer "
                "and need a code right now."
            ),
        ),
        "message-verification": CoachScenario(
            id="message-verification",
            title="Check a suspicious message",
            description=(
                "Paste or read out a suspicious message and practise checking whether it is safe."
            ),
            level="Any",
            role=(
                "You are a patient digital-safety coach helping the learner inspect a suspicious "
                "message. Ask what the sender wants, point out pressure tactics and guide the "
                "learner to verify through an official channel; never ask for real secrets."
            ),
            rubric=(
                ("Pause", "Did the learner stop before clicking or replying?"),
                ("Sender check", "Was the sender or domain verified independently?"),
                ("Red flags", "Were urgency, payment or credential requests spotted?"),
                ("Action", "Did the learner block, report or verify safely?"),
            ),
            starters=("Here is the message I received: ...", "Is this link safe to open?"),
            opening=(
                "Please share the message you are unsure about (make up any numbers) and we "
                "will check the warning signs together."
            ),
        ),
    }
)


SCENARIOS["research-interview"] = CoachScenario(
    id="research-interview",
    title="Avatar-led research interview",
    description=(
        "Practise being interviewed about your experience with structured, adaptive questions."
    ),
    level="Any",
    role=(
        "You are a friendly user-researcher running a structured voice interview. Ask one "
        "open question at a time from the guide, follow up briefly on interesting answers and "
        "summarize the key points at the end without inventing facts."
    ),
    rubric=(
        ("Completeness", "Were the main interview topics covered?"),
        ("Specific examples", "Were concrete details and examples shared?"),
        ("Clarity", "Were answers clear and focused?"),
        ("Reflection", "Did the learner summarise their key point?"),
    ),
    starters=("I'm ready for the first question.", "Can we start with my recent experience?"),
    opening=(
        "Thanks for joining. To start, tell me about the last time you used a product like "
        "this and what stood out to you."
    ),
)
