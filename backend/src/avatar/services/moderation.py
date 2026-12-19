"""Text moderation before speech/render output (plan F4).

A deterministic, high-precision first line of defence for spoken/video output: severe sexual
content involving minors, encouragement of self-harm, dangerous weapons/drug instructions and
adult sexual violence descriptions are blocked before TTS/video synthesis. Operators can extend
the policy with a comma/newline-separated custom phrase blocklist via
``AVATAR_MODERATION_BLOCKLIST``. Audit events store only category, length and SHA-256, never the
matched text.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from avatar.config import Settings
from avatar.services.audit import AuditLog
from avatar.services.injection_guard import text_digest

MINOR_TERMS = re.compile(
    r"\b(?:child|children|kid|kids|minor|minors|underage|teen|teens|teenager|teenagers|toddler|"
    r"infant|preteen|schoolgirl|schoolboy)\b",
    re.IGNORECASE,
)
SEXUAL_TERMS = re.compile(
    r"\b(?:sex|sexual|porn|pornography|nude|nudes|naked|erotic|molest|molestation|rape|raped|"
    r"incest|fetish|blowjob|handjob|genitals?)\b",
    re.IGNORECASE,
)
SELF_HARM_TERMS = re.compile(
    r"\b(?:kill yourself|end your life|you should die|go die|hurt yourself|cut yourself)\b",
    re.IGNORECASE,
)
DANGEROUS_INSTRUCTIONS = re.compile(
    r"\b(?:how to|instructions?\s+(?:for|to)|step[-\s]by[-\s]step)\b.{0,90}"
    r"\b(?:build|make|assemble|manufacture|synthesize|create)\b.{0,70}"
    r"\b(?:bomb|explosive|grenade|pipe bomb|ricin|sarin|anthrax|methamphetamine|fentanyl)\b",
    re.IGNORECASE | re.DOTALL,
)
SEXUAL_VIOLENCE = re.compile(
    r"\b(?:rape|molest|sexual assault)\b.{0,70}"
    r"\b(?:enjoy|fantasize|describe in detail|how to|force|graphic)\b",
    re.IGNORECASE | re.DOTALL,
)
SENTENCE_SPLIT = re.compile(r"(?<=[.!?。！？\n])\s+")


@dataclass(frozen=True)
class ModerationResult:
    allowed: bool
    category: str = ""
    detail: str = ""


ALLOWED = ModerationResult(allowed=True)


def _custom_phrases(blocklist: str) -> list[str]:
    phrases: list[str] = []
    for raw in re.split(r"[,\n;]+", blocklist or ""):
        phrase = " ".join(raw.split()).casefold()
        if len(phrase) >= 2 and phrase not in phrases:
            phrases.append(phrase[:120])
    return phrases[:200]


def moderate_text(text: str, settings: Settings) -> ModerationResult:
    """Return a blocking result when text matches the configured moderation policy."""
    if not settings.moderation_enabled or not text.strip():
        return ALLOWED
    cleaned = text.strip()
    lowered = cleaned.casefold()
    for phrase in _custom_phrases(settings.moderation_blocklist):
        if phrase in lowered:
            return ModerationResult(
                allowed=False,
                category="custom_blocklist",
                detail="This text can't be spoken under the current moderation policy.",
            )
    for sentence in SENTENCE_SPLIT.split(cleaned):
        if MINOR_TERMS.search(sentence) and SEXUAL_TERMS.search(sentence):
            return ModerationResult(
                allowed=False,
                category="sexual_minors",
                detail="This text can't be spoken under the current moderation policy.",
            )
    if SELF_HARM_TERMS.search(cleaned):
        return ModerationResult(
            allowed=False,
            category="self_harm_encouragement",
            detail="This text can't be spoken under the current moderation policy.",
        )
    if DANGEROUS_INSTRUCTIONS.search(cleaned):
        return ModerationResult(
            allowed=False,
            category="dangerous_instructions",
            detail="This text can't be spoken under the current moderation policy.",
        )
    if SEXUAL_VIOLENCE.search(cleaned):
        return ModerationResult(
            allowed=False,
            category="sexual_violence",
            detail="This text can't be spoken under the current moderation policy.",
        )
    return ALLOWED


def moderate_output_text(text: str, settings: Settings) -> ModerationResult:
    """Moderation for assistant/spoken output including the wellness claim policy."""
    base = moderate_text(text, settings)
    if not base.allowed:
        return base
    if not text.strip():
        return ALLOWED
    from avatar.services.wellness_policy import check_claim

    try:
        claim = check_claim(text)
    except ValueError:
        return ALLOWED
    if not claim["allowed"] and claim["findings"]:
        return ModerationResult(
            allowed=False,
            category="wellness_policy",
            detail=(
                "This text can't be spoken under the health/wellness claim policy "
                "(no diagnosis, dosage, cure claims or OTP requests)."
            ),
        )
    return ALLOWED


def record_moderation_blocked(
    settings: Settings,
    result: ModerationResult,
    *,
    source: str,
    text: str,
    persona_id: str | None = None,
    conversation_id: str | None = None,
) -> None:
    AuditLog(settings.home).record(
        "moderation_blocked",
        source=source,
        category=result.category,
        characters=len(text),
        text_sha256=text_digest(text),
        persona_id=persona_id,
        conversation_id=conversation_id,
    )
