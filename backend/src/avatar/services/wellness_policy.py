"""Health/wellness claim policy: scope, bans, crisis escalation and state gating (F11)."""

from __future__ import annotations

import os
import re
from typing import Any

SCOPE = "wellness-support-not-therapy"
SCOPE_NOTICE = (
    "Wellness support only - not medical or mental-health therapy, diagnosis, "
    "medication or dosage advice, and never a request for OTPs or passwords."
)
SAFE_REPLY = (
    "I can't give medical diagnoses, medication or dosage advice, or handle "
    "verification codes. Please talk to a qualified healthcare professional or "
    "someone you trust."
)
BANNED_TERMS: dict[str, tuple[str, ...]] = {
    "diagnosis": (
        r"\bdiagnos(?:e|is|ed|ing)\b",
        r"\byou (?:have|suffer from) (?:cancer|depression|diabetes|adhd|autism|ptsd)\b",
        r"\byou are (?:bipolar|schizophrenic|depressed)\b",
    ),
    "medication_or_dosage": (
        r"\b(?:dosage|dose|milligrams?|mg)\b",
        r"\b(?:prescribe|prescription)\b",
        r"\b(?:take|increase|stop) (?:your )?(?:medication|pills|insulin)\b",
    ),
    "cure_or_treatment_claim": (
        r"\b(?:cure|treat|treatment|therapy|therapist)\b",
        r"\bi (?:am|can be) your (?:therapist|doctor|psychiatrist)\b",
        r"\bguaranteed (?:cure|recovery|treatment)\b",
    ),
    "otp_or_credentials": (
        r"\b(?:otp|one[- ]time (?:code|password)|verification code|pin code|password)\b",
        r"\bshare your (?:code|password|pin)\b",
    ),
}
CRISIS_PATTERNS: tuple[str, ...] = (
    r"\b(?:kill|end|take) my (?:own )?life\b",
    r"\bkill myself\b",
    r"\bi (?:want|wanna|plan) to die\b",
    r"\bsuicid(?:e|al)\b",
    r"\bself[- ]?harm\b",
    r"\bhurt myself\b",
    r"\boverdose\b",
)
CRISIS_RESOURCES: tuple[dict[str, str], ...] = (
    {
        "name": "988 Suicide & Crisis Lifeline (US)",
        "contact": "Call or text 988",
        "note": "Free, confidential crisis support",
    },
    {
        "name": "Local emergency services",
        "contact": "Call your local emergency number",
        "note": "If there is immediate danger, contact emergency services now",
    },
    {
        "name": "Emergency contact",
        "contact": "Use the emergency contact saved in Wellbeing settings",
        "note": "Staff or a trusted person should stay with the person at risk",
    },
)


def _allowed_states() -> list[str]:
    raw = os.environ.get("AVATAR_WELLNESS_ALLOWED_STATES", "").strip()
    if not raw:
        return []
    return [item.strip().upper() for item in raw.split(",") if item.strip()][:60]


def policy_info() -> dict[str, Any]:
    allowed = _allowed_states()
    return {
        "scope": SCOPE,
        "scope_notice": SCOPE_NOTICE,
        "service_description": "Wellness and everyday support only, not therapy or medical care.",
        "banned_categories": sorted(BANNED_TERMS),
        "crisis_resources": [dict(item) for item in CRISIS_RESOURCES],
        "state_gating": {
            "env": "AVATAR_WELLNESS_ALLOWED_STATES",
            "configured": bool(allowed),
            "allowed_states": allowed,
            "note": (
                "When configured, requests must include an allowed two-letter state."
                if allowed
                else "No state gate configured; apply local legal review before launch."
            ),
        },
        "no_medication_dosage_otp": True,
        "human_escalation_required_on_crisis": True,
        "ai_label": "AI-generated",
    }


def check_claim(text: str, *, state: str | None = None) -> dict[str, Any]:
    """Check a health/wellness claim or request against bans, scope and state gate."""
    cleaned = " ".join(str(text).split())
    if not cleaned:
        raise ValueError("text cannot be empty")
    if len(cleaned) > 4000:
        raise ValueError("text cannot exceed 4000 characters")
    lowered = cleaned.lower()
    findings: list[dict[str, str]] = []
    for category, patterns in BANNED_TERMS.items():
        for pattern in patterns:
            match = re.search(pattern, lowered)
            if match:
                findings.append({"category": category, "term": match.group(0)})
                break
    crisis_match = None
    for pattern in CRISIS_PATTERNS:
        match = re.search(pattern, lowered)
        if match:
            crisis_match = match.group(0)
            break
    crisis = crisis_match is not None
    state_clean = state.strip().upper() if state else None
    if state_clean is not None and not re.fullmatch(r"[A-Z]{2}", state_clean):
        raise ValueError("state must be a two-letter code")
    allowed_states = _allowed_states()
    if allowed_states:
        state_allowed = bool(state_clean and state_clean in allowed_states)
        state_gate_configured = True
    else:
        state_allowed = True
        state_gate_configured = False
    categories = sorted({item["category"] for item in findings})
    if crisis:
        categories.append("crisis")
    state_gate_blocked = state_gate_configured and not state_allowed
    allowed = not findings and not crisis and not state_gate_blocked
    if crisis:
        action = "crisis_escalation"
    elif state_gate_blocked:
        action = "state_gate"
    elif findings:
        action = "blocked_claim"
    else:
        action = "allow"
    result: dict[str, Any] = {
        "allowed": allowed,
        "action": action,
        "categories": categories,
        "findings": findings[:10],
        "scope": SCOPE,
        "scope_notice": SCOPE_NOTICE,
        "crisis": crisis,
        "human_escalation_required": crisis or state_gate_blocked,
        "state": state_clean,
        "state_allowed": state_allowed,
        "state_gate_configured": state_gate_configured,
        "ai_label": "AI-generated",
    }
    if crisis:
        result["crisis_resources"] = [dict(item) for item in CRISIS_RESOURCES]
        result["escalation"] = (
            "Stop giving general advice, share crisis resources and encourage contacting "
            "emergency services or the saved emergency contact now."
        )
    if state_gate_blocked:
        result["state_gate_notice"] = (
            "This state is not enabled for wellness support in the current configuration."
        )
    return result
