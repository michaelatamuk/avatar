"""Wave 3 capability registry and honest local-only foundation.

Batch 1 abilities (Diagram, Vector, Mix/Master) are CPU-first and never require a GPU worker.
The registry advertises each ability's label, availability, honest note and what local setup is
needed when unavailable; the UI can render disabled / "needs local setup" states from this data
without faking output. No cloud service is referenced or called.
"""

from __future__ import annotations

from typing import Any

from avatar.config import Settings
from avatar.services import diagram as diagram_service
from avatar.services import mix_master as mix_master_service
from avatar.services import vector as vector_service

BATCH_ID = "wave3-batch1"
LABEL = "Wave 3 local-only abilities"
NOTE = (
    "Wave 3 batch 1 abilities run on this machine only with deterministic local fallbacks. "
    "No cloud service is called and no GPU worker is required; optional models are marked and "
    "never faked when missing."
)


def info(settings: Settings) -> dict[str, Any]:
    mix = mix_master_service.info(settings)
    mix_available = bool(mix["ffmpeg_available"])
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
