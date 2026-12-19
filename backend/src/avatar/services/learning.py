"""Local learning helpers: pronunciation scoring, read-along feedback and skill mastery (K2, K4)."""

from __future__ import annotations

import json
import re
from difflib import SequenceMatcher
from typing import Any

from sqlalchemy.orm import Session

from avatar.models import LocalSetting

MASTERY_KEY = "learning_mastery_map"
MASTERY_LEVELS = ("new", "practicing", "proficient", "mastered")
SKILLS: dict[str, dict[str, Any]] = {
    "pronunciation": {"label": "Pronunciation", "prerequisites": []},
    "vocabulary": {"label": "Vocabulary", "prerequisites": ["pronunciation"]},
    "fluency": {"label": "Fluency", "prerequisites": ["vocabulary"]},
    "confidence": {"label": "Speaking confidence", "prerequisites": ["fluency"]},
}


def _words(value: str) -> list[str]:
    return re.findall(r"[^\W_]+", value.lower(), flags=re.UNICODE)


def compare_pronunciation(expected: str, transcript: str) -> dict[str, Any]:
    exp_words = _words(expected)
    got_words = _words(transcript)
    matcher = SequenceMatcher(None, exp_words, got_words)
    blocks = matcher.get_matching_blocks()
    matched = sum(block.size for block in blocks)
    word_status: list[dict[str, Any]] = []
    for index, word in enumerate(exp_words):
        hit = any(block.a <= index < block.a + block.size for block in blocks)
        word_status.append({"word": word, "matched": hit})
    missing = [
        exp_words[index]
        for index in range(len(exp_words))
        if not any(block.a <= index < block.a + block.size for block in blocks)
    ]
    extra = [
        got_words[index]
        for index in range(len(got_words))
        if not any(block.b <= index < block.b + block.size for block in blocks)
    ]
    score = round(100.0 * matched / max(1, len(exp_words)), 1)
    return {
        "expected": expected,
        "transcript": transcript,
        "score": score,
        "matched_words": matched,
        "total_words": len(exp_words),
        "missing_words": missing[:20],
        "extra_words": extra[:20],
        "words": word_status,
    }


def read_along_feedback(expected: str, transcript: str) -> dict[str, Any]:
    comparison = compare_pronunciation(expected, transcript)
    score = float(comparison["score"])
    missing = list(comparison["missing_words"])
    if score >= 95:
        praise = "Wonderful reading! Every word was clear."
        next_focus = "Try the next passage with a bit more expression."
    elif score >= 70:
        praise = "Great effort! Most of the words were clear."
        next_focus = (
            f"Practise these words together: {', '.join(missing[:4])}."
            if missing
            else "Read it once more slowly and smoothly."
        )
    elif score > 0:
        praise = "Nice try! Let's read it once together, then you try again."
        next_focus = (
            f"Slow down and sound out: {', '.join(missing[:5])}."
            if missing
            else "Point to each word as you read it aloud."
        )
    else:
        praise = "Let's read the passage together first, then you can try."
        next_focus = "Listen once, then read the first sentence aloud."
    return {
        **comparison,
        "passed": score >= 85,
        "praise": praise,
        "next_focus": next_focus,
    }


def _mastery_settings(session: Session) -> dict[str, dict[str, Any]]:
    row = session.get(LocalSetting, MASTERY_KEY)
    raw: dict[str, Any] = {}
    if row is not None and row.value:
        try:
            parsed = json.loads(row.value)
            if isinstance(parsed, dict):
                raw = parsed
        except ValueError:
            raw = {}
    return {
        skill: {
            "attempts": int(raw.get(skill, {}).get("attempts", 0)),
            "correct": int(raw.get(skill, {}).get("correct", 0)),
            "level": int(raw.get(skill, {}).get("level", 0)),
            "last_error": str(raw.get(skill, {}).get("last_error", "")),
        }
        for skill in SKILLS
    }


def _level_for(attempts: int, correct: int) -> int:
    if attempts <= 0:
        return 0
    accuracy = correct / attempts
    if accuracy < 0.4:
        return 1
    if accuracy < 0.6 or attempts < 3:
        return 2 if accuracy >= 0.6 else 1
    if attempts >= 6 and accuracy >= 0.8:
        return 3
    return 2


def mastery_snapshot(session: Session) -> dict[str, Any]:
    data = _mastery_settings(session)
    skills: list[dict[str, Any]] = []
    for skill, config in SKILLS.items():
        stats = data[skill]
        prereqs = list(config["prerequisites"])
        locked = any(data[p]["level"] < 2 for p in prereqs)
        skills.append(
            {
                "id": skill,
                "label": config["label"],
                "prerequisites": prereqs,
                "locked": locked,
                "attempts": stats["attempts"],
                "correct": stats["correct"],
                "accuracy": round(stats["correct"] / stats["attempts"], 2)
                if stats["attempts"]
                else 0.0,
                "level": stats["level"],
                "level_name": MASTERY_LEVELS[stats["level"]],
                "last_error": stats["last_error"],
            }
        )
    return {"skills": skills, "levels": list(MASTERY_LEVELS)}


def record_mastery(
    session: Session, skill: str, *, correct: bool, error: str = ""
) -> dict[str, Any]:
    if skill not in SKILLS:
        raise ValueError(f"Unknown skill: {skill[:40]}")
    data = _mastery_settings(session)
    entry = data[skill]
    entry["attempts"] += 1
    if correct:
        entry["correct"] += 1
    entry["level"] = _level_for(entry["attempts"], entry["correct"])
    if error.strip():
        entry["last_error"] = " ".join(error.split())[:120]
    elif correct:
        entry["last_error"] = ""
    row = session.get(LocalSetting, MASTERY_KEY)
    if row is None:
        session.add(LocalSetting(key=MASTERY_KEY, value=json.dumps(data, ensure_ascii=False)))
    else:
        row.value = json.dumps(data, ensure_ascii=False)
    session.commit()
    return mastery_snapshot(session)
