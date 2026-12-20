"""Vector: deterministic local template SVG badge / icon / spot illustration generator.

Prompt keywords select an icon from a small built-in library; style and palette presets frame
it as a round badge, flat icon or rounded spot illustration. Output is clean, editable SVG with
a safe 120x120 viewBox and 2-3 palette colours. No model or network call is used; StarVector or
an LLM SVG code path is optional later.
"""

from __future__ import annotations

import hashlib
import html
import re
from typing import Any

LABEL = "Local vector SVG"
NOTE = "Deterministic local template SVG; StarVector/LLM optional later."
FALLBACK_NOTE = "No library keyword matched, so a deterministic abstract emblem was drawn. Deterministic local template SVG; StarVector/LLM optional later."
MAX_PROMPT = 500
MIN_SIZE = 64
MAX_SIZE = 1024
DEFAULT_SIZE = 240
DEFAULT_STYLE = "badge"
DEFAULT_PALETTE = "calm"

PALETTES: dict[str, dict[str, str]] = {
    "calm": {
        "id": "calm",
        "title": "Calm",
        "background": "#e8f0f7",
        "primary": "#3f6d8c",
        "secondary": "#8fb8c9",
        "accent": "#f2c57c",
        "ink": "#1f3340",
    },
    "sunset": {
        "id": "sunset",
        "title": "Sunset",
        "background": "#fff0e3",
        "primary": "#d95f3b",
        "secondary": "#f2a65a",
        "accent": "#7a3e65",
        "ink": "#3b1f2b",
    },
    "forest": {
        "id": "forest",
        "title": "Forest",
        "background": "#e9f2e4",
        "primary": "#2f6b4f",
        "secondary": "#8fbf8f",
        "accent": "#e3b04b",
        "ink": "#1e3327",
    },
    "ocean": {
        "id": "ocean",
        "title": "Ocean",
        "background": "#e4f4f7",
        "primary": "#1f6f8b",
        "secondary": "#61c0bf",
        "accent": "#ffd166",
        "ink": "#16323d",
    },
    "mono": {
        "id": "mono",
        "title": "Mono",
        "background": "#f1f1ef",
        "primary": "#2b2b2b",
        "secondary": "#8a8a86",
        "accent": "#d9d7cf",
        "ink": "#1a1a1a",
    },
}

STYLES: list[dict[str, str]] = [
    {
        "id": "badge",
        "title": "Round badge",
        "description": "Circular sticker badge with a ring and soft background.",
    },
    {
        "id": "icon",
        "title": "Flat icon",
        "description": "Symbol only on a transparent background, ready for UI use.",
    },
    {
        "id": "spot",
        "title": "Spot illustration",
        "description": "Rounded square spot illustration with a framed background.",
    },
]
STYLE_IDS = {item["id"] for item in STYLES}

# Each body uses tokens {p} primary, {s} secondary, {a} accent, {i} ink, {b} background.
ICONS: list[dict[str, Any]] = [
    {
        "id": "leaf",
        "title": "Leaf",
        "keywords": ["leaf", "leaves", "plant", "botanical", "nature", "eco"],
        "body": (
            '<path d="M92 26C64 26 34 42 28 76c0 10 6 18 16 18 34 0 50-30 48-68Z" fill="{s}"/>'
            '<path d="M92 26C72 44 54 62 38 88" fill="none" stroke="{p}" stroke-width="5" stroke-linecap="round"/>'
            '<path d="M66 52c8 0 14 4 18 10M52 68c7 0 12 3 16 8" fill="none" stroke="{p}" stroke-width="3.5" stroke-linecap="round"/>'
            '<circle cx="36" cy="90" r="5" fill="{a}"/>'
        ),
    },
    {
        "id": "lantern",
        "title": "Lantern",
        "keywords": ["lantern", "lamp", "light", "glow", "festival"],
        "body": (
            '<path d="M60 22v10" stroke="{i}" stroke-width="4" stroke-linecap="round"/>'
            '<path d="M48 34h24" stroke="{i}" stroke-width="5" stroke-linecap="round"/>'
            '<rect x="34" y="36" width="52" height="56" rx="18" fill="{s}" stroke="{p}" stroke-width="4"/>'
            '<rect x="46" y="46" width="28" height="36" rx="12" fill="{a}"/>'
            '<path d="M44 92h32" stroke="{i}" stroke-width="5" stroke-linecap="round"/>'
            '<path d="M60 58c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11Z" fill="{p}"/>'
        ),
    },
    {
        "id": "castle",
        "title": "Castle",
        "keywords": ["castle", "fort", "fortress", "palace", "kingdom", "tower"],
        "body": (
            '<path d="M28 96V50h16v10h8V42h16v18h8V50h16v46Z" fill="{s}" stroke="{p}" stroke-width="4" stroke-linejoin="round"/>'
            '<path d="M28 50l8-14 8 14M76 50l8-14 8 14" fill="{a}" stroke="{p}" stroke-width="4" stroke-linejoin="round"/>'
            '<path d="M54 96V74a6 6 0 0 1 12 0v22Z" fill="{p}"/>'
            '<path d="M56 62h8" stroke="{a}" stroke-width="4" stroke-linecap="round"/>'
        ),
    },
    {
        "id": "rocket",
        "title": "Rocket",
        "keywords": ["rocket", "launch", "space", "ship", "startup", "boost"],
        "body": (
            '<path d="M60 20c16 12 24 30 24 48l-8 12H44l-8-12c0-18 8-36 24-48Z" fill="{s}" stroke="{p}" stroke-width="4" stroke-linejoin="round"/>'
            '<circle cx="60" cy="54" r="9" fill="{a}" stroke="{p}" stroke-width="4"/>'
            '<path d="M44 72L32 86l14-2M76 72l12 14-14-2" fill="{p}" stroke="{p}" stroke-width="4" stroke-linejoin="round"/>'
            '<path d="M52 88c2 8 5 12 8 14 3-2 6-6 8-14Z" fill="{a}"/>'
        ),
    },
    {
        "id": "star",
        "title": "Star",
        "keywords": ["star", "stars", "wish", "magic", "favorite", "rating"],
        "body": (
            '<path d="M60 22l11 25 27 3-20 18 6 27-24-14-24 14 6-27-20-18 27-3Z" fill="{a}" stroke="{p}" stroke-width="4" stroke-linejoin="round"/>'
            '<circle cx="60" cy="58" r="7" fill="{s}"/>'
        ),
    },
    {
        "id": "shield",
        "title": "Shield",
        "keywords": ["shield", "guard", "protect", "security", "safe", "trust", "privacy"],
        "body": (
            '<path d="M60 20l32 12v26c0 20-12 34-32 42-20-8-32-22-32-42V32Z" fill="{s}" stroke="{p}" stroke-width="4" stroke-linejoin="round"/>'
            '<path d="M46 60l10 10 20-22" fill="none" stroke="{a}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>'
            '<path d="M60 28v72" stroke="{p}" stroke-width="2" opacity="0.25"/>'
        ),
    },
    {
        "id": "book",
        "title": "Book",
        "keywords": ["book", "books", "read", "reading", "story", "library", "journal"],
        "body": (
            '<path d="M22 32c14-4 26-2 38 6 12-8 24-10 38-6v56c-14-4-26-2-38 6-12-8-24-10-38-6Z" fill="{s}" stroke="{p}" stroke-width="4" stroke-linejoin="round"/>'
            '<path d="M60 38v56" stroke="{p}" stroke-width="4"/>'
            '<path d="M32 48c7-1 13 0 19 3M32 60c7-1 13 0 19 3M70 51c6-3 12-4 19-3M70 63c6-3 12-4 19-3" fill="none" stroke="{a}" stroke-width="3.5" stroke-linecap="round"/>'
        ),
    },
    {
        "id": "note",
        "title": "Music note",
        "keywords": ["note", "music", "song", "melody", "audio", "sound", "sing"],
        "body": (
            '<path d="M54 32v42M54 32l34-8v40" fill="none" stroke="{p}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>'
            '<ellipse cx="44" cy="78" rx="14" ry="10" fill="{a}" stroke="{p}" stroke-width="4"/>'
            '<ellipse cx="78" cy="68" rx="14" ry="10" fill="{a}" stroke="{p}" stroke-width="4"/>'
            '<path d="M88 34l-16 4" stroke="{s}" stroke-width="6" stroke-linecap="round"/>'
        ),
    },
    {
        "id": "wave",
        "title": "Wave",
        "keywords": ["wave", "waves", "water", "sea", "ocean", "river", "beach"],
        "body": (
            '<path d="M18 50c10-14 20-14 30 0s20 14 30 0 20-14 24 0" fill="none" stroke="{p}" stroke-width="7" stroke-linecap="round"/>'
            '<path d="M18 70c10-14 20-14 30 0s20 14 30 0 20-14 24 0" fill="none" stroke="{s}" stroke-width="7" stroke-linecap="round"/>'
            '<path d="M18 90c10-12 20-12 30 0s20 12 30 0 20-12 24 0" fill="none" stroke="{a}" stroke-width="7" stroke-linecap="round"/>'
        ),
    },
    {
        "id": "mountain",
        "title": "Mountain",
        "keywords": ["mountain", "mountains", "peak", "hike", "trail", "outdoor", "summit"],
        "body": (
            '<path d="M20 92L52 38l16 26 8-10 24 38Z" fill="{s}" stroke="{p}" stroke-width="4" stroke-linejoin="round"/>'
            '<path d="M52 38l9 16-8-3-6 6-5-5Z" fill="{a}"/>'
            '<circle cx="86" cy="34" r="10" fill="{a}"/>'
        ),
    },
    {
        "id": "cat",
        "title": "Cat",
        "keywords": ["cat", "cats", "kitten", "kitty", "pet", "feline"],
        "body": (
            '<path d="M34 46L30 26l20 12M86 46l4-20-20 12" fill="{s}" stroke="{p}" stroke-width="4" stroke-linejoin="round"/>'
            '<path d="M32 52c0-16 12-26 28-26s28 10 28 26c0 18-12 30-28 30S32 70 32 52Z" fill="{s}" stroke="{p}" stroke-width="4"/>'
            '<circle cx="48" cy="54" r="4" fill="{i}"/><circle cx="72" cy="54" r="4" fill="{i}"/>'
            '<path d="M56 64l4 4 4-4" fill="{a}" stroke="{a}" stroke-width="3" stroke-linejoin="round"/>'
            '<path d="M24 60l14 2M24 70l14-2M96 60l-14 2M96 70l-14-2" stroke="{a}" stroke-width="3" stroke-linecap="round"/>'
        ),
    },
    {
        "id": "robot",
        "title": "Robot",
        "keywords": ["robot", "bot", "ai", "android", "assistant", "machine"],
        "body": (
            '<path d="M60 24v10" stroke="{p}" stroke-width="4" stroke-linecap="round"/><circle cx="60" cy="20" r="6" fill="{a}"/>'
            '<rect x="30" y="34" width="60" height="46" rx="14" fill="{s}" stroke="{p}" stroke-width="4"/>'
            '<circle cx="46" cy="54" r="5" fill="{i}"/><circle cx="74" cy="54" r="5" fill="{i}"/>'
            '<path d="M48 68h24" stroke="{p}" stroke-width="4" stroke-linecap="round"/>'
            '<rect x="20" y="48" width="8" height="18" rx="4" fill="{a}"/><rect x="92" y="48" width="8" height="18" rx="4" fill="{a}"/>'
            '<path d="M42 80v8M78 80v8" stroke="{p}" stroke-width="4" stroke-linecap="round"/>'
        ),
    },
    {
        "id": "heart",
        "title": "Heart",
        "keywords": ["heart", "love", "care", "kind", "favorite"],
        "body": (
            '<path d="M60 94S22 72 22 46c0-12 9-20 20-20 8 0 14 4 18 11 4-7 10-11 18-11 11 0 20 8 20 20 0 26-38 48-38 48Z" fill="{s}" stroke="{p}" stroke-width="4" stroke-linejoin="round"/>'
            '<path d="M42 42c3-5 8-6 12-4" fill="none" stroke="{a}" stroke-width="5" stroke-linecap="round"/>'
        ),
    },
    {
        "id": "sun",
        "title": "Sun",
        "keywords": ["sun", "sunny", "morning", "summer", "daylight", "shine"],
        "body": (
            '<circle cx="60" cy="60" r="22" fill="{a}" stroke="{p}" stroke-width="4"/>'
            '<path d="M60 18v12M60 90v12M18 60h12M90 60h12M30 30l9 9M81 81l9 9M90 30l-9 9M39 81l-9 9" stroke="{s}" stroke-width="6" stroke-linecap="round"/>'
        ),
    },
    {
        "id": "cloud",
        "title": "Cloud",
        "keywords": ["cloud", "clouds", "sky", "weather", "rain", "dream"],
        "body": (
            '<path d="M34 84a16 16 0 0 1-2-32 22 22 0 0 1 42-8 18 18 0 0 1 24 17 15 15 0 0 1-8 23Z" fill="{s}" stroke="{p}" stroke-width="4" stroke-linejoin="round"/>'
            '<path d="M44 72c6 4 20 4 28 0" fill="none" stroke="{a}" stroke-width="4" stroke-linecap="round"/>'
        ),
    },
    {
        "id": "tree",
        "title": "Tree",
        "keywords": ["tree", "pine", "forest", "wood", "camp", "winter"],
        "body": (
            '<rect x="54" y="70" width="12" height="26" rx="4" fill="{p}"/>'
            '<path d="M60 20l26 30H70l22 26H28l22-26H36Z" fill="{s}" stroke="{p}" stroke-width="4" stroke-linejoin="round"/>'
            '<circle cx="60" cy="42" r="6" fill="{a}"/>'
        ),
    },
    {
        "id": "compass",
        "title": "Compass",
        "keywords": ["compass", "travel", "explore", "journey", "direction", "map", "guide"],
        "body": (
            '<circle cx="60" cy="60" r="36" fill="{s}" stroke="{p}" stroke-width="4"/>'
            '<circle cx="60" cy="60" r="28" fill="none" stroke="{a}" stroke-width="2" stroke-dasharray="3 5"/>'
            '<path d="M78 42L66 66 42 78l12-24Z" fill="{a}" stroke="{p}" stroke-width="3.5" stroke-linejoin="round"/>'
            '<circle cx="60" cy="60" r="4" fill="{i}"/>'
        ),
    },
    {
        "id": "bulb",
        "title": "Light bulb",
        "keywords": ["bulb", "idea", "lightbulb", "brainstorm", "think", "insight", "creativity"],
        "body": (
            '<path d="M60 22a26 26 0 0 0-16 46c4 4 6 8 6 12h20c0-4 2-8 6-12A26 26 0 0 0 60 22Z" fill="{a}" stroke="{p}" stroke-width="4" stroke-linejoin="round"/>'
            '<path d="M50 88h20M54 96h12" stroke="{p}" stroke-width="4" stroke-linecap="round"/>'
            '<path d="M60 44v22M52 54h16" stroke="{s}" stroke-width="4" stroke-linecap="round"/>'
        ),
    },
    {
        "id": "cup",
        "title": "Cup",
        "keywords": ["cup", "coffee", "tea", "cafe", "morning", "mug"],
        "body": (
            '<path d="M30 44h48v22a22 22 0 0 1-22 22h-4a22 22 0 0 1-22-22Z" fill="{s}" stroke="{p}" stroke-width="4" stroke-linejoin="round"/>'
            '<path d="M78 50h8a10 10 0 0 1 0 20h-8" fill="none" stroke="{p}" stroke-width="4" stroke-linecap="round"/>'
            '<path d="M44 24c-4 5 4 8 0 13M60 24c-4 5 4 8 0 13" fill="none" stroke="{a}" stroke-width="4" stroke-linecap="round"/>'
            '<path d="M34 94h44" stroke="{p}" stroke-width="4" stroke-linecap="round"/>'
        ),
    },
    {
        "id": "crown",
        "title": "Crown",
        "keywords": ["crown", "king", "queen", "royal", "winner", "premium", "award"],
        "body": (
            '<path d="M26 84l-6-42 22 16 18-28 18 28 22-16-6 42Z" fill="{a}" stroke="{p}" stroke-width="4" stroke-linejoin="round"/>'
            '<path d="M28 92h64" stroke="{p}" stroke-width="5" stroke-linecap="round"/>'
            '<circle cx="60" cy="66" r="5" fill="{s}"/>'
        ),
    },
    {
        "id": "spark",
        "title": "Spark",
        "keywords": ["spark", "sparkle", "idea", "abstract", "emblem", "logo"],
        "body": (
            '<path d="M60 20l8 24 24 8-24 8-8 24-8-24-24-8 24-8Z" fill="{s}" stroke="{p}" stroke-width="4" stroke-linejoin="round"/>'
            '<circle cx="60" cy="52" r="7" fill="{a}"/>'
        ),
    },
]
ICONS_BY_ID = {icon["id"]: icon for icon in ICONS}
_ICON_PATTERNS = [
    (
        icon,
        re.compile(
            r"(?<![a-z0-9])(?:" + "|".join(re.escape(word) for word in icon["keywords"]) + r")(?![a-z0-9])",
            re.IGNORECASE,
        ),
    )
    for icon in ICONS
]


def list_icons() -> list[dict[str, Any]]:
    return [{"id": icon["id"], "title": icon["title"], "keywords": list(icon["keywords"])} for icon in ICONS]


def list_styles() -> list[dict[str, str]]:
    return [dict(style) for style in STYLES]


def list_palettes() -> list[dict[str, Any]]:
    return [
        {
            "id": palette["id"],
            "title": palette["title"],
            "colors": {
                "background": palette["background"],
                "primary": palette["primary"],
                "secondary": palette["secondary"],
                "accent": palette["accent"],
                "ink": palette["ink"],
            },
        }
        for palette in PALETTES.values()
    ]


def info() -> dict[str, Any]:
    return {
        "icons": list_icons(),
        "styles": list_styles(),
        "palettes": list_palettes(),
        "defaults": {"style": DEFAULT_STYLE, "palette": DEFAULT_PALETTE, "size": DEFAULT_SIZE},
        "label": LABEL,
        "local_only": True,
        "worker_required": False,
        "note": NOTE,
    }


def _match_icon(prompt: str) -> dict[str, Any] | None:
    best: dict[str, Any] | None = None
    best_score = 0
    for icon, pattern in _ICON_PATTERNS:
        score = len({match.group(0).lower() for match in pattern.finditer(prompt)})
        if score > best_score:
            best = icon
            best_score = score
    return best


def _paint(fragment: str, palette: dict[str, str]) -> str:
    return (
        fragment.replace("{p}", palette["primary"])
        .replace("{s}", palette["secondary"])
        .replace("{a}", palette["accent"])
        .replace("{i}", palette["ink"])
        .replace("{b}", palette["background"])
    )


def _decor_dots(seed: int, palette: dict[str, str], style_id: str) -> str:
    if style_id == "icon":
        return ""
    dots = []
    shifts = (0, 7, 13)
    for index, shift in enumerate(shifts):
        x = 26 + ((seed >> (shift + index * 3)) % 68)
        y = 26 + ((seed >> (shift + 5 + index * 3)) % 68)
        colour = palette["accent"] if index != 1 else palette["secondary"]
        dots.append(f'<circle cx="{x}" cy="{y}" r="2.4" fill="{colour}" opacity="0.85"/>')
    return "".join(dots)


def render_vector(
    *,
    prompt: str = "",
    style: str = DEFAULT_STYLE,
    palette: str = DEFAULT_PALETTE,
    size: int | None = None,
) -> dict[str, Any]:
    cleaned_prompt = " ".join(str(prompt or "").split())
    if not cleaned_prompt:
        raise ValueError("Prompt cannot be empty")
    if len(cleaned_prompt) > MAX_PROMPT:
        raise ValueError(f"Prompt is too long (max {MAX_PROMPT} characters)")
    style_id = str(style or DEFAULT_STYLE).strip().lower()
    if style_id not in STYLE_IDS:
        raise ValueError(f"style must be one of {', '.join(sorted(STYLE_IDS))}")
    palette_id = str(palette or DEFAULT_PALETTE).strip().lower()
    if palette_id not in PALETTES:
        raise ValueError(f"palette must be one of {', '.join(PALETTES)}")
    if size is None:
        resolved_size = DEFAULT_SIZE
    else:
        try:
            resolved_size = int(size)
        except (TypeError, ValueError) as exc:
            raise ValueError("size must be a whole number between 64 and 1024") from exc
        if resolved_size < MIN_SIZE or resolved_size > MAX_SIZE:
            raise ValueError(f"size must be between {MIN_SIZE} and {MAX_SIZE}")

    matched = _match_icon(cleaned_prompt)
    fallback = matched is None
    icon = matched or ICONS_BY_ID["spark"]
    palette_data = PALETTES[palette_id]
    seed = int(
        hashlib.sha256(f"{cleaned_prompt.casefold()}|{style_id}|{palette_id}".encode()).hexdigest()[:12],
        16,
    )
    body = _paint(icon["body"], palette_data)
    dots = _decor_dots(seed, palette_data, style_id)
    if style_id == "badge":
        frame = (
            f'<circle cx="60" cy="60" r="53" fill="{palette_data["background"]}"/>'
            f'<circle cx="60" cy="60" r="49" fill="none" stroke="{palette_data["secondary"]}" '
            f'stroke-width="3" opacity="0.75"/>'
        )
    elif style_id == "spot":
        frame = (
            f'<rect x="10" y="10" width="100" height="100" rx="26" fill="{palette_data["background"]}"/>'
            f'<rect x="16" y="16" width="88" height="88" rx="20" fill="none" '
            f'stroke="{palette_data["secondary"]}" stroke-width="2" opacity="0.6"/>'
        )
    else:
        frame = ""
    style_title = next((item["title"] for item in STYLES if item["id"] == style_id), style_id)
    label_text = f"{icon['title']} {style_title.lower()}"
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{resolved_size}" height="{resolved_size}" '
        f'viewBox="0 0 120 120" role="img" aria-label="{html.escape(label_text)}">'
        f"<title>{html.escape(icon['title'])} ({html.escape(style_id)} vector)</title>"
        f"{frame}"
        f'<g fill="none" stroke-linecap="round" stroke-linejoin="round">{body}</g>'
        f"{dots}"
        "</svg>"
    )
    note = FALLBACK_NOTE if fallback else NOTE
    return {
        "svg": svg,
        "icon": icon["id"],
        "title": icon["title"],
        "prompt": cleaned_prompt,
        "style": style_id,
        "palette": palette_id,
        "palette_title": palette_data["title"],
        "size": resolved_size,
        "fallback": fallback,
        "seed": f"{seed:x}",
        "label": LABEL,
        "note": note,
    }
