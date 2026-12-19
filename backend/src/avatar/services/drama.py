"""Short-form dialogue drama pack: 9:16 hook -> turn -> reveal scenes (P2)."""

from __future__ import annotations

import re
from typing import Any

AIGC_LABEL = {
    "zh": "AI 生成",
    "en": "AI-generated",
    "required": True,
    "baked": True,
    "visible_for_seconds": 2.0,
}
BEAT_SECONDS = 3.5

TEMPLATES: dict[str, dict[str, Any]] = {
    "hook-turn-reveal": {
        "name": "Hook -> Turn -> Reveal",
        "description": "Three-beat short scene for teasers and social video.",
        "roles": ["Host", "Guest"],
        "is_drill": False,
        "safety_note": "Fictional scene; keep the baked AI label visible.",
        "lines": [
            ("hook", 0, "Wait until you hear what happened with {topic}."),
            ("turn", 1, "It seemed ordinary at first, and then {topic} changed everything."),
            ("reveal", 0, "Here is the part about {topic} nobody expected."),
        ],
    },
    "anti-fraud-drill": {
        "name": "Anti-fraud drill",
        "description": "Clearly labelled practice scene that warns instead of instructing.",
        "roles": ["Narrator", "Caller", "Target"],
        "is_drill": True,
        "safety_note": (
            "Labelled anti-fraud practice drill. This is not a real bank or police call; "
            "never request codes, passwords or payments."
        ),
        "lines": [
            (
                "hook",
                0,
                "Labeled practice drill about {topic} — this is not a real bank or police call.",
            ),
            (
                "turn",
                1,
                "A real bank never asks for your secret code or pushes you to pay "
                "quickly about {topic}.",
            ),
            ("reveal", 2, "Pause, hang up and call the number on your card about {topic}."),
        ],
    },
    "museum-teaser": {
        "name": "Museum teaser",
        "description": "Short gallery or exhibition teaser with a fictional host.",
        "roles": ["Docent", "Visitor"],
        "is_drill": False,
        "safety_note": "Fictional character label; factual claims need curator approval.",
        "lines": [
            ("hook", 0, "One object tells the whole story of {topic}."),
            ("turn", 1, "Look closer — {topic} hides a detail most visitors walk past."),
            ("reveal", 0, "Come and see {topic} for yourself in the gallery this week."),
        ],
    },
    "language-micro-drama": {
        "name": "Language micro-drama",
        "description": "Two-line everyday situation for language practice.",
        "roles": ["Teacher", "Learner"],
        "is_drill": False,
        "safety_note": "Fictional dialogue for practice; no real people portrayed.",
        "lines": [
            ("hook", 0, "Let us practise a short scene about {topic}."),
            ("turn", 1, "Try saying it this way: in this situation about {topic}, keep it simple."),
            ("reveal", 0, "Great — now swap roles and try {topic} again."),
        ],
    },
}


def _clean_topic(topic: str) -> str:
    cleaned = " ".join(topic.split())
    if not cleaned:
        raise ValueError("Topic cannot be empty")
    if len(cleaned) > 180:
        raise ValueError("Topic cannot exceed 180 characters")
    if re.search(r"\b(?:otp|one[- ]time code|password|pin code)\b", cleaned, re.I):
        raise ValueError("Topic must not ask for passwords, PINs or one-time codes")
    return cleaned


def list_templates() -> list[dict[str, Any]]:
    return [
        {
            "id": template_id,
            "name": data["name"],
            "description": data["description"],
            "default_roles": list(data["roles"]),
            "beats": ["hook", "turn", "reveal"],
            "format": "9:16",
            "is_drill": bool(data["is_drill"]),
            "safety_note": data["safety_note"],
        }
        for template_id, data in TEMPLATES.items()
    ]


def build_episodes(
    *,
    template: str = "hook-turn-reveal",
    topic: str,
    language: str = "en",
    personas: list[str] | None = None,
    episodes: int = 1,
    series_title: str | None = None,
) -> dict[str, Any]:
    """Build one or more 9:16 dialogue scenes with baked AI labels and subtitles."""
    key = template.strip().lower()
    if key not in TEMPLATES:
        raise ValueError(f"template must be one of {', '.join(sorted(TEMPLATES))}")
    data = TEMPLATES[key]
    clean_topic = _clean_topic(topic)
    count = int(episodes)
    if count < 1 or count > 10:
        raise ValueError("episodes must be between 1 and 10")
    language_code = " ".join(language.split())[:16].lower() or "en"
    if personas is not None:
        cleaned = [" ".join(str(name).split())[:40] for name in personas if str(name).strip()]
        if len(cleaned) < 2 or len(cleaned) > 3:
            raise ValueError("personas must list two or three speaking roles")
        if len(set(name.lower() for name in cleaned)) != len(cleaned):
            raise ValueError("personas must be unique")
        if any(not name for name in cleaned):
            raise ValueError("persona names cannot be empty")
        roles = cleaned
    else:
        roles = list(data["roles"])
    title_base = " ".join((series_title or clean_topic).split())[:120]
    scenes: list[dict[str, Any]] = []
    for number in range(1, count + 1):
        beats: list[dict[str, Any]] = []
        subtitles: list[dict[str, Any]] = []
        cursor = 0.0
        for beat_index, (beat, role_slot, line_template) in enumerate(data["lines"]):
            speaker = roles[role_slot % len(roles)]
            text_value = line_template.format(topic=clean_topic)
            if count > 1:
                text_value = f"{text_value} (Part {number})"
            start = round(cursor, 2)
            end = round(cursor + BEAT_SECONDS, 2)
            beats.append(
                {
                    "beat": beat,
                    "index": beat_index + 1,
                    "speaker": speaker,
                    "text": text_value,
                    "start_seconds": start,
                    "end_seconds": end,
                }
            )
            subtitles.append({"start_seconds": start, "end_seconds": end, "text": text_value})
            cursor = end
        scenes.append(
            {
                "episode": number,
                "title": f"{title_base} - Episode {number}" if count > 1 else title_base,
                "format": "9:16",
                "aspect_ratio": "9:16",
                "resolution": {"width": 1080, "height": 1920},
                "language": language_code,
                "beats": beats,
                "subtitles": subtitles,
                "total_seconds": round(cursor, 2),
                "aigc_label": dict(AIGC_LABEL),
                "ai_label_baked": True,
                "disclosure_spoken": bool(data["is_drill"]),
                "is_drill": bool(data["is_drill"]),
            }
        )
    return {
        "template": key,
        "template_name": data["name"],
        "topic": clean_topic,
        "language": language_code,
        "roles": roles,
        "format": "9:16",
        "aigc_label": dict(AIGC_LABEL),
        "safety_note": data["safety_note"],
        "is_drill": bool(data["is_drill"]),
        "episode_count": count,
        "episodes": scenes,
    }
