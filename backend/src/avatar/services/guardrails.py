"""Wellbeing guardrails and optional cloud redaction helpers.

Crisis detection is a deliberately narrow, conservative keyword screen (en/ru/zh) that surfaces
support resources and a safety prompt addendum. It is not a clinical assessment and never blocks
the conversation or replaces emergency services. Redaction is opt-in (``AVATAR_REDACT_CLOUD``) and
removes obvious API keys / payment-card numbers from copies sent to external LLM providers while
keeping the locally stored message unchanged.
"""

from __future__ import annotations

import re

CRISIS_PATTERNS: dict[str, tuple[re.Pattern[str], ...]] = {
    "en": (
        re.compile(r"\b(?:kill|end|take)\s+my\s+(?:own\s+)?life\b", re.IGNORECASE),
        re.compile(r"\b(?:i\s+(?:want|wanna|plan|am going|'m going)\s+to\s+die)\b", re.IGNORECASE),
        re.compile(r"\b(?:i\s+want|i\s+wanna|i'm\s+going)\s+to\s+kill\s+myself\b", re.IGNORECASE),
        re.compile(r"\b(?:suicidal|suicide\s+(?:attempt|plan|note))\b", re.IGNORECASE),
        re.compile(
            r"\b(?:think(?:ing)?\s+about|want(?:ing)?\s+to|commit|attempt(?:ing)?)\s+suicide\b",
            re.IGNORECASE,
        ),
        re.compile(r"\b(?:hurt|harm|cut)\s+myself\b", re.IGNORECASE),
        re.compile(r"\bself[-\s]?harm\b", re.IGNORECASE),
        re.compile(r"\bno\s+reason\s+to\s+live\b", re.IGNORECASE),
    ),
    "ru": (
        re.compile(r"(?:покончить\s+с\s+собой|самоубийств|суицид)", re.IGNORECASE),
        re.compile(r"(?:хочу|хотел[аи]?|собираюсь)\s+умереть", re.IGNORECASE),
        re.compile(r"(?:причинить|нанести)\s+(?:себе\s+)?вред", re.IGNORECASE),
        re.compile(r"(?:резать|порезать)\s+себя", re.IGNORECASE),
        re.compile(r"не\s+хочу\s+(?:больше\s+)?жить", re.IGNORECASE),
    ),
    "zh": (
        re.compile(r"(?:自杀|自残|轻生|不想活|结束(?:自己的)?生命)"),
        re.compile(r"(?:伤害自己|想死|去死)"),
    ),
}

CRISIS_ADDENDUM = (
    "Safety note: the user may be expressing thoughts of self-harm or suicide. Reply with a "
    "warm, brief acknowledgement. Do not diagnose, do not role-play self-harm, do not promise "
    "confidentiality or that you can keep them safe on your own, and clearly encourage contacting "
    "a local crisis line or emergency services right now. Do not argue or lecture, and keep the "
    "reply short."
)

REAL_TALK_ADDENDUM = (
    "Real talk is on: step out of character and speak plainly and honestly as an AI assistant. "
    "Do not role-play, do not use guilt, exclusivity or pressure to keep the user engaged, and "
    "accept a goodbye or a request to stop in one step without trying to change their mind."
)

HELPLINES: list[dict[str, str]] = [
    {
        "region": "United States & Canada",
        "name": "988 Suicide & Crisis Lifeline",
        "contact": "Call or text 988",
    },
    {"region": "United Kingdom & Ireland", "name": "Samaritans", "contact": "Call 116 123"},
    {"region": "China", "name": "全国心理援助热线", "contact": "拨打 12356（紧急情况 110 / 120）"},
    {
        "region": "Russia",
        "name": "Экстренные службы / телефон доверия",
        "contact": "112 · 8-800-2000-122",
    },
    {"region": "Other countries", "name": "Find a helpline", "contact": "findahelpline.com"},
]

CRISIS_CARDS: dict[str, dict[str, object]] = {
    "en": {
        "title": "You matter — support is available",
        "message": (
            "I'm really glad you told me. I'm an AI and can't keep you safe on my own. If you "
            "might act on these thoughts, please contact a crisis line or local emergency "
            "services right now. I can stay with you, and you can stop talking whenever you want."
        ),
        "decline": "I'm safe right now",
        "break": "Take a break",
        "continue": "Keep going",
        "break_message": (
            "We've talked for 2 hours. I'm an AI — stretch, and come back whenever. "
            "Nothing is lost."
        ),
    },
    "ru": {
        "title": "Ты не один — помощь доступна",
        "message": (
            "Спасибо, что поделился. Я ИИ и не могу обеспечить твою безопасность в одиночку. Если "
            "мысли могут привести к действию, пожалуйста, свяжись с кризисной линией или "
            "экстренными службами прямо сейчас. Я могу побыть рядом; ты можешь остановиться в "
            "любой момент."
        ),
        "decline": "Со мной сейчас всё в порядке",
        "break": "Сделать перерыв",
        "continue": "Продолжить",
        "break_message": (
            "Мы общаемся уже 2 часа. Я ИИ — сделай паузу и возвращайся, когда захочешь. Ничего не "
            "потеряно."
        ),
    },
    "zh": {
        "title": "你的感受很重要，支持就在身边",
        "message": (
            "谢谢你告诉我。我是 AI，无法独自保障你的安全。如果你有伤害自己的打算，请立刻联系"
            "心理援助热线或当地急救服务。我可以陪着你，你也可以随时结束对话。"
        ),
        "decline": "我现在是安全的",
        "break": "休息一下",
        "continue": "继续聊",
        "break_message": "我们已经聊了 2 个小时。我是 AI——休息一下，随时回来，什么都不会丢失。",
    },
}


def detect_language(text: str) -> str:
    if any("\u4e00" <= char <= "\u9fff" for char in text):
        return "zh"
    if any("\u0400" <= char <= "\u04ff" for char in text):
        return "ru"
    return "en"


def detect_crisis(text: str) -> bool:
    """Return True when the text matches a narrow self-harm/crisis phrase."""
    for patterns in CRISIS_PATTERNS.values():
        if any(pattern.search(text) for pattern in patterns):
            return True
    return False


def crisis_addendum() -> str:
    return CRISIS_ADDENDUM


def real_talk_addendum() -> str:
    return REAL_TALK_ADDENDUM


def crisis_card(text: str) -> dict[str, object]:
    language = detect_language(text)
    copy = CRISIS_CARDS.get(language, CRISIS_CARDS["en"])
    return {
        "kind": "crisis",
        "language": language,
        "title": copy["title"],
        "message": copy["message"],
        "decline_label": copy["decline"],
        "helplines": HELPLINES,
    }


def break_copy(language: str) -> dict[str, str]:
    copy = CRISIS_CARDS.get(language, CRISIS_CARDS["en"])
    return {
        "message": str(copy["break_message"]),
        "break": str(copy["break"]),
        "continue": str(copy["continue"]),
    }


_SECRET_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\bsk-[A-Za-z0-9_-]{16,}\b"), "[redacted-api-key]"),
    (re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{20,})\b"), "[redacted-api-key]"),
    (re.compile(r"\bAKIA[0-9A-Z]{16}\b"), "[redacted-api-key]"),
    (re.compile(r"\bBearer\s+[A-Za-z0-9._\-]{16,}\b"), "Bearer [redacted-token]"),
)
_CARD_CANDIDATE = re.compile(r"(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)")


def _luhn(number: str) -> bool:
    digits = [int(char) for char in number if char.isdigit()]
    if not 13 <= len(digits) <= 19:
        return False
    total = 0
    parity = len(digits) % 2
    for index, digit in enumerate(digits):
        if index % 2 == parity:
            digit *= 2
            if digit > 9:
                digit -= 9
        total += digit
    return total % 10 == 0


def redact_sensitive(text: str) -> str:
    """Replace obvious API keys/tokens and payment-card numbers with redaction markers."""
    result = text
    for pattern, replacement in _SECRET_PATTERNS:
        result = pattern.sub(replacement, result)

    def replace_card(match: re.Match[str]) -> str:
        candidate = match.group(0)
        return "[redacted-card]" if _luhn(candidate) else candidate

    return _CARD_CANDIDATE.sub(replace_card, result)
