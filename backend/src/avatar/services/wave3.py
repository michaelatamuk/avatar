"""Wave 3 capability registry and honest local-only foundation.

Batch 1 abilities (Diagram, Vector, Mix/Master) are CPU-first and never require a GPU worker.
Batch 2 abilities (Sketch, Erase, Relight, Voice Design and Sense) add worker-gated creation
modes and deterministic local fallbacks. Batch 3 adds Express, Gaze, Sense audio/face gates and
Duplex/Omni (turn-based STT + LLM + TTS fallback). Batch 4 adds Interpreter (text translation
through the configured non-mock LLM or labelled local phrase/echo fallback, with the local Dub
pipeline as the audio fallback) and Avatar 3D (static GLB through the local TripoSR sculpt worker;
rigged avatars and 3D avatar clips gated behind a local avatar-3d worker). The registry advertises
each ability's label, availability, honest note and what local setup is needed when unavailable;
the UI can render disabled / "needs local setup" states from this data without faking output. No
cloud service is referenced or called.
"""

from __future__ import annotations

from typing import Any

from avatar.config import Settings
from avatar.services import avatar3d as avatar3d_service
from avatar.services import diagram as diagram_service
from avatar.services import duplex as duplex_service
from avatar.services import erase as erase_service
from avatar.services import express as express_service
from avatar.services import gaze as gaze_service
from avatar.services import interpreter as interpreter_service
from avatar.services import mix_master as mix_master_service
from avatar.services import relight as relight_service
from avatar.services import sense as sense_service
from avatar.services import sketch as sketch_service
from avatar.services import vector as vector_service
from avatar.services import voice_design as voice_design_service

BATCH_ID = "wave3-batch1"
LABEL = "Wave 3 local-only abilities"
NOTE = (
    "Wave 3 abilities run on this machine only with deterministic local fallbacks. "
    "No cloud service is called; optional models are marked and worker-gated abilities are "
    "never faked when missing."
)


def info(settings: Settings) -> dict[str, Any]:
    mix = mix_master_service.info(settings)
    mix_available = bool(mix["ffmpeg_available"])
    sketch = sketch_service.info(settings)
    erase = erase_service.info(settings)
    relight_service.info(settings)
    voice_design_service.info()
    express = express_service.info(settings)
    gaze = gaze_service.info(settings)
    duplex = duplex_service.info(settings)
    interpreter = interpreter_service.info(settings)
    avatar3d = avatar3d_service.info(settings)
    capabilities: list[dict[str, Any]] = [
        {
            "id": "diagram",
            "title": "Diagram",
            "description": ("Turn a text outline into a deterministic local SVG flowchart or mind map with clean labels, palettes and SVG/HTML/JSON export."),
            "local_only": True,
            "worker_required": False,
            "available": True,
            "label": diagram_service.LABEL,
            "note": diagram_service.NOTE,
            "missing_worker_note": ("Nothing extra is needed: Diagram renders locally on CPU. An LLM structure planner is optional later and is not required."),
            "optional_engine": "LLM outline structuring (optional, not enabled)",
            "endpoints": [
                "GET /api/diagram/presets",
                "POST /api/diagram/render",
                "POST /api/diagram/export",
            ],
            "styles": list(diagram_service.PALETTES),
        },
        {
            "id": "vector",
            "title": "Vector",
            "description": ("Generate deterministic local SVG icons, badges and spot illustrations from prompt keywords with style and colour presets."),
            "local_only": True,
            "worker_required": False,
            "available": True,
            "label": vector_service.LABEL,
            "note": vector_service.NOTE,
            "missing_worker_note": (
                "Nothing extra is needed: Vector renders template SVGs locally on CPU. "
                "StarVector/OmniSVG or an LLM SVG path are optional later and not required."
            ),
            "optional_engine": "StarVector/OmniSVG or LLM SVG code path (optional, not enabled)",
            "endpoints": ["GET /api/vector/icons", "POST /api/vector/render"],
            "styles": [style["id"] for style in vector_service.STYLES],
            "palettes": list(vector_service.PALETTES),
        },
        {
            "id": "mix_master",
            "title": "Mix / Master",
            "description": (
                "Normalise audio loudness or peaks locally with ffmpeg presets (clean, "
                "-14 LUFS, podcast -16 LUFS, broadcast -23 LUFS, peak -1 dBFS) and download WAV."
            ),
            "local_only": True,
            "worker_required": False,
            "available": mix_available,
            "label": mix_master_service.LABEL,
            "note": mix["note"],
            "missing_worker_note": (
                "Needs a local ffmpeg binary (set AVATAR_FFMPEG_PATH or put ffmpeg on PATH). "
                "No cloud audio service is used; the API returns an honest 422 when ffmpeg is "
                "unavailable."
            ),
            "optional_engine": "Matchering/DeepAFx mastering models (optional, not enabled)",
            "endpoints": [
                "GET /api/mix-master/presets",
                "POST /api/mix-master/clips",
                "GET /api/mix-master/clips/{id}",
                "GET /api/mix-master/clips/{id}/download",
            ],
            "presets": [preset["id"] for preset in mix_master_service.list_presets()],
        },
        {
            "id": "sketch",
            "title": "Sketch",
            "description": (
                "Clean an uploaded sketch into a local lineart preview PNG; sketch-conditioned "
                "image generation is gated behind a local sketch/ControlNet worker."
            ),
            "local_only": True,
            "worker_required": True,
            "available": bool(sketch["available"]),
            "label": sketch["label"],
            "note": sketch["note"],
            "missing_worker_note": (
                "Sketch preview works locally with Pillow; generating an image from a sketch "
                "needs local sketch/ControlNet worker. No fake generated image is produced."
            ),
            "optional_engine": "SD + ControlNet Scribble/Lineart on the local worker (optional, not enabled)",
            "endpoints": [
                "GET /api/sketch/info",
                "POST /api/sketch/preview",
                "POST /api/sketch/render",
            ],
            "preview_available": True,
        },
        {
            "id": "erase",
            "title": "Erase",
            "description": ("Image and video object removal / inpainting gated behind a local LaMa/ProPainter worker; disabled honestly with no fake erase."),
            "local_only": True,
            "worker_required": True,
            "available": bool(erase["available"]),
            "label": erase["label"],
            "note": erase["note"],
            "missing_worker_note": (
                "Needs local inpaint/removal worker (LaMa/ProPainter). No fake erased image or "
                "video is produced and no records are created when it is unavailable."
            ),
            "optional_engine": "LaMa (image) / ProPainter or E2FGVI (video) on the local worker (optional, not enabled)",
            "endpoints": [
                "GET /api/erase/info",
                "POST /api/erase/images",
                "POST /api/erase/videos",
            ],
        },
        {
            "id": "relight",
            "title": "Relight",
            "description": (
                "Apply a real local Pillow brightness/colour grade (warm, cool, golden, "
                "soft-studio, noir) and download a PNG; neural relighting stays optional."
            ),
            "local_only": True,
            "worker_required": False,
            "available": True,
            "label": relight_service.LABEL,
            "note": relight_service.NOTE,
            "missing_worker_note": (
                "Local relight works on CPU with Pillow colour grading; real scene relighting needs local IC-Light/SwitchLight worker and is never faked."
            ),
            "optional_engine": "IC-Light/SwitchLight on the local worker (optional, not enabled)",
            "endpoints": [
                "GET /api/relight/presets",
                "POST /api/relight/images",
                "GET /api/relight/images/{id}",
                "GET /api/relight/images/{id}/download",
            ],
            "presets": [preset["id"] for preset in relight_service.list_presets()],
        },
        {
            "id": "voice_design",
            "title": "Voice Design / Direct",
            "description": (
                "Save described voice designs with delivery directions and render local TTS "
                "audio; direction is ignored with an honest note until a directed-TTS model exists."
            ),
            "local_only": True,
            "worker_required": False,
            "available": True,
            "label": voice_design_service.LABEL,
            "note": voice_design_service.NOTE,
            "missing_worker_note": (
                "No model weights are needed to save voice designs; rendering uses the local "
                "TTS voice worker and direction falls back to default TTS with an honest note."
            ),
            "optional_engine": "Local directed-TTS / multi-speaker model (optional, not enabled)",
            "endpoints": [
                "GET /api/voice-design/info",
                "GET /api/voice-design/voices",
                "POST /api/voice-design/voices",
                "POST /api/voice-design/render",
            ],
            "presets": [preset["id"] for preset in voice_design_service.list_presets()],
            "directions": [direction["id"] for direction in voice_design_service.list_directions()],
        },
        {
            "id": "sense",
            "title": "Sense",
            "description": (
                "Deterministic transcript heuristics: word count, pace estimate from duration, "
                "filler ratio, simple tone word lists and a 0-100 engagement score."
            ),
            "local_only": True,
            "worker_required": False,
            "available": True,
            "label": sense_service.LABEL,
            "note": sense_service.NOTE,
            "missing_worker_note": (
                "Transcript heuristics run locally on CPU; real audio emotion/prosody and face signals need a local emotion/prosody worker and are never faked."
            ),
            "optional_engine": "wav2vec2 emotion / MediaPipe face signals (optional, not enabled)",
            "endpoints": [
                "GET /api/sense/info",
                "POST /api/sense/analyze",
                "POST /api/sense/analyze-audio",
                "POST /api/sense/analyze-face",
            ],
        },
        {
            "id": "express",
            "title": "Express",
            "description": (
                "Audio-driven full-face emotion and micro-expressions beyond lips, gated behind a "
                "local expression/EMO-style worker; disabled honestly with no fake output."
            ),
            "local_only": True,
            "worker_required": True,
            "available": bool(express["available"]),
            "label": express["label"],
            "note": express["note"],
            "missing_worker_note": (
                "Expression and micro-expression animation needs local expression/EMO-style worker; no fake expression clip is produced when it is unavailable."
            ),
            "optional_engine": express["optional_engine"],
            "endpoints": list(express["endpoints"]),
        },
        {
            "id": "gaze",
            "title": "Gaze",
            "description": (
                "Eye-contact / gaze redirection for presenter clips, gated behind a local gaze/DeepVOG-style worker; disabled honestly with no fake output."
            ),
            "local_only": True,
            "worker_required": True,
            "available": bool(gaze["available"]),
            "label": gaze["label"],
            "note": gaze["note"],
            "missing_worker_note": (
                "Eye-contact/gaze redirection needs local gaze/DeepVOG-style worker; no fake gaze-corrected clip is produced when it is unavailable."
            ),
            "optional_engine": gaze["optional_engine"],
            "endpoints": list(gaze["endpoints"]),
        },
        {
            "id": "duplex",
            "title": "Duplex / Omni",
            "description": (
                "Full-duplex speech-to-speech conversation gated behind a local Omni worker; "
                "without it, turns use the local STT + LLM + TTS pipeline with a latency note."
            ),
            "local_only": True,
            "worker_required": True,
            "available": bool(duplex["full_duplex_available"]),
            "fallback_available": bool(duplex["fallback_available"]),
            "label": duplex["label"],
            "note": duplex["note"],
            "latency_note": duplex["latency_note"],
            "missing_worker_note": (
                "Full-duplex speech-to-speech needs a local Omni worker (Qwen2.5-Omni/Qwen3-Omni/"
                "MiniCPM-o/Moshi). Without it, Duplex uses the turn-based local STT + LLM + TTS "
                "pipeline with an honest latency note; no fake full-duplex audio is produced."
            ),
            "optional_engine": duplex["optional_engine"],
            "endpoints": list(duplex["endpoints"]),
        },
        {
            "id": "interpreter",
            "title": "Interpreter",
            "description": (
                "Streaming speech-to-speech translation gated behind a local streaming translation worker; "
                "without it, text sessions translate through the configured non-mock LLM or a labelled local "
                "phrase/echo fallback, with the local Dub pipeline (STT + LLM + TTS) as the audio fallback."
            ),
            "local_only": True,
            "worker_required": True,
            "available": bool(interpreter["streaming_worker_available"]),
            "fallback_available": bool(interpreter["fallback_available"]),
            "label": interpreter["label"],
            "note": interpreter["note"],
            "streaming_note": interpreter["streaming_note"],
            "fallback_note": interpreter["fallback_note"],
            "missing_worker_note": (
                "Streaming speech-to-speech translation needs a local streaming worker "
                "(SeamlessStreaming / quantized Omni). Without it, text translation uses the configured "
                "non-mock LLM or a deterministic labelled local phrase/echo fallback, and the local Dub "
                "pipeline (STT + LLM + TTS) is the audio fallback with a latency note; no fake streaming "
                "audio is produced."
            ),
            "optional_engine": interpreter["optional_engine"],
            "endpoints": list(interpreter["endpoints"]),
        },
        {
            "id": "avatar3d",
            "title": "Avatar 3D",
            "description": (
                "Single-photo 3D head/body and rigged avatar export. Static GLB models use the local "
                "TripoSR sculpt worker; rigged animation and 3D avatar clips need a local avatar-3d worker "
                "and stay disabled honestly when missing."
            ),
            "local_only": True,
            "worker_required": True,
            "available": bool(avatar3d["rigged_avatar_available"]),
            "fallback_available": bool(avatar3d["sculpt_available"]),
            "sculpt_available": bool(avatar3d["sculpt_available"]),
            "rigged_avatar_available": bool(avatar3d["rigged_avatar_available"]),
            "label": avatar3d["label"],
            "note": avatar3d["note"],
            "viewer_note": avatar3d["viewer_note"],
            "rigged_note": avatar3d["rigged_note"],
            "missing_worker_note": (
                "Static GLB export needs the local TripoSR sculpt worker; rigged 3D avatars, a live rigged "
                "viewer and animated 3D avatar clips need a local avatar-3d worker (PIFuHD/ECON/TeCH/SMPL-X). "
                "No fake GLB or rigged animation is produced when they are unavailable."
            ),
            "optional_engine": avatar3d["optional_engine"],
            "endpoints": list(avatar3d["endpoints"]),
        },
    ]
    return {
        "batch": BATCH_ID,
        "capabilities": capabilities,
        "label": LABEL,
        "local_only": True,
        "worker_required": False,
        "note": NOTE,
        "missing_worker_pattern": {
            "available": False,
            "badge": "Needs local setup",
            "note": "Show capability.missing_worker_note instead of faking output.",
        },
    }
