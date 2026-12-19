"""China GB 45438-2025 labelling profile (plan F9): spoken notice and opening-frame banner."""

from __future__ import annotations

import io
import json
import os
import subprocess
import tempfile
import uuid
import wave
from pathlib import Path
from typing import Any

from avatar.config import Settings
from avatar.services.brand_kit import find_brand_font, find_ffmpeg

COMPLIANCE_FILENAME = "compliance.json"
PROFILES = {"standard", "cn_gb45438"}
NOTICE_TEXTS = {
    "zh": "本内容由人工智能生成。",
    "en": "This content is AI-generated.",
}
OPENING_BANNER_SECONDS = 2.0
OPENING_BANNER_LABELS = {"zh": "AI 生成", "en": "AI-generated content"}
DEFAULT_COMPLIANCE: dict[str, str] = {"profile": "standard"}

_CJK_FONT_CANDIDATES = [
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",
    "/usr/share/fonts/truetype/arphic/uming.ttc",
    "C:/Windows/Fonts/msyhbd.ttc",
    "C:/Windows/Fonts/msyh.ttc",
    "C:/Windows/Fonts/simhei.ttf",
]


def validate_compliance(data: dict[str, Any]) -> dict[str, str]:
    profile = str(data.get("profile") or "standard").strip().lower()
    if profile not in PROFILES:
        raise ValueError("profile must be 'standard' or 'cn_gb45438'")
    return {"profile": profile}


def compliance_path(settings: Settings) -> Path:
    return settings.home / COMPLIANCE_FILENAME


def load_compliance(settings: Settings) -> dict[str, str]:
    path = compliance_path(settings)
    data: dict[str, Any] = {}
    if path.is_file():
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                data = raw
        except (OSError, ValueError):
            data = {}
    try:
        return validate_compliance({**DEFAULT_COMPLIANCE, **data})
    except ValueError:
        return validate_compliance(DEFAULT_COMPLIANCE)


def save_compliance(settings: Settings, data: dict[str, Any]) -> dict[str, str]:
    saved = validate_compliance(data)
    path = compliance_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temp.write_text(json.dumps(saved, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)
    return saved


def spoken_notice_text(profile: str, language: str = "zh") -> str:
    if profile != "cn_gb45438":
        return ""
    return NOTICE_TEXTS.get(language, NOTICE_TEXTS["zh"])


def _banner_font(settings: Settings) -> tuple[str | None, bool]:
    for candidate in _CJK_FONT_CANDIDATES:
        if Path(candidate).is_file():
            return candidate, True
    return find_brand_font(settings), False


def opening_banner_label(settings: Settings) -> str:
    _font, cjk = _banner_font(settings)
    return OPENING_BANNER_LABELS["zh" if cjk else "en"]


def compliance_snapshot(settings: Settings) -> dict[str, Any]:
    profile = load_compliance(settings)["profile"]
    active = profile == "cn_gb45438"
    notice = NOTICE_TEXTS["zh"] if active else ""
    label = opening_banner_label(settings) if active else ""
    return {
        "profile": profile,
        "active": active,
        "notice_text": notice,
        "spoken_notice": {"enabled": active, "language": "zh", "text": notice},
        "opening_banner": {
            "enabled": active,
            "seconds": int(OPENING_BANNER_SECONDS),
            "label": label,
        },
        "available": find_ffmpeg(settings) is not None and _banner_font(settings)[0] is not None,
    }


def concat_wav(left: bytes, right: bytes) -> bytes | None:
    """Concatenate two PCM WAV clips with matching parameters, or return None."""
    try:
        with (
            wave.open(io.BytesIO(left), "rb") as first,
            wave.open(io.BytesIO(right), "rb") as second,
        ):
            layout = (first.getnchannels(), first.getsampwidth(), first.getframerate())
            other = (second.getnchannels(), second.getsampwidth(), second.getframerate())
            if layout != other:
                return None
            frames = first.readframes(first.getnframes()) + second.readframes(second.getnframes())
            params = first.getparams()
        out = io.BytesIO()
        with wave.open(out, "wb") as handle:
            handle.setnchannels(params.nchannels)
            handle.setsampwidth(params.sampwidth)
            handle.setframerate(params.framerate)
            handle.writeframes(frames)
        return out.getvalue()
    except (wave.Error, EOFError, OSError, ValueError):
        return None


def _escape_drawtext(text_value: str) -> str:
    return text_value.replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")


def opening_banner_filters(settings: Settings) -> list[str]:
    font, cjk = _banner_font(settings)
    if not font:
        return []
    label = OPENING_BANNER_LABELS["zh" if cjk else "en"]
    font_filter = font.replace("\\", "/").replace(":", "\\:")
    return [
        f"drawtext=fontfile='{font_filter}':text='{_escape_drawtext(label)}':"
        "expansion=none:fontcolor=white@0.96:fontsize=28:box=1:boxcolor=black@0.65:"
        f"boxborderw=14:x=(w-text_w)/2:y=(h/7):enable='lt(t,{OPENING_BANNER_SECONDS:.2f})'"
    ]


def apply_opening_banner(settings: Settings, video: bytes) -> tuple[bytes, bool]:
    """Overlay the AI-generated opening banner for the first 2 seconds of an MP4."""
    ffmpeg = find_ffmpeg(settings)
    filters = opening_banner_filters(settings)
    if ffmpeg is None or not filters:
        return video, False
    filter_graph = ",".join(filters)
    try:
        with tempfile.TemporaryDirectory(prefix="avatar-banner-") as tmp:
            source = Path(tmp) / "source.mp4"
            target = Path(tmp) / "banner.mp4"
            source.write_bytes(video)
            proc = subprocess.run(
                [
                    ffmpeg,
                    "-y",
                    "-v",
                    "error",
                    "-i",
                    str(source),
                    "-vf",
                    filter_graph,
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "20",
                    "-pix_fmt",
                    "yuv420p",
                    "-c:a",
                    "copy",
                    "-movflags",
                    "+faststart",
                    str(target),
                ],
                capture_output=True,
                text=True,
                timeout=90,
                check=False,
            )
            if proc.returncode == 0 and target.is_file() and target.stat().st_size > 0:
                return target.read_bytes(), True
            return video, False
    except (OSError, subprocess.SubprocessError):
        return video, False
