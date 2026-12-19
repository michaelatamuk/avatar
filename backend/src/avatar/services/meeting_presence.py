"""Virtual-camera / meeting presence kit built on the OBS overlay scene (A7)."""

from __future__ import annotations

from typing import Any

from avatar.services.obs_overlay import OVERLAY_GUIDE, build_obs_scene_collection

MEETING_PRESETS: dict[str, dict[str, Any]] = {
    "zoom": {
        "platform": "Zoom",
        "camera_source": "OBS Virtual Camera",
        "steps": [
            "In Zoom open Settings -> Video and choose OBS Virtual Camera.",
            "Set your display name to the labelled AI identity "
            "(for example 'Lyra (AI-generated)').",
            "Say the spoken disclosure before your first reply: you are an AI-generated host.",
            "Keep the baked AI label visible in the overlay during the whole meeting.",
            "Ask participants for consent before recording or transcribing the meeting.",
        ],
        "disclosure": "Hello, I am {name}, an AI-generated avatar. I will say when I am not sure.",
    },
    "teams": {
        "platform": "Microsoft Teams",
        "camera_source": "OBS Virtual Camera",
        "steps": [
            "In Teams open Settings -> Devices and pick OBS Virtual Camera as the camera.",
            "Use the labelled AI display name and say the disclosure before speaking.",
            "Keep the AI-generated badge visible; do not present the avatar as a human colleague.",
            "Check your organisation's recording and meeting-AI policy first.",
        ],
        "disclosure": "Hello, I am {name}, an AI-generated avatar joining this meeting.",
    },
    "discord": {
        "platform": "Discord",
        "camera_source": "OBS Virtual Camera",
        "steps": [
            "In Discord voice/video settings choose OBS Virtual Camera.",
            "Rename yourself with the AI label, or introduce yourself as an AI-generated host.",
            "Say the spoken disclosure before your first reply and keep the overlay label visible.",
        ],
        "disclosure": "Hello, I am {name}, an AI-generated avatar.",
    },
    "meet": {
        "platform": "Google Meet",
        "camera_source": "OBS Virtual Camera",
        "steps": [
            "In Google Meet settings choose OBS Virtual Camera.",
            "Use the labelled AI display name, say the disclosure and keep the AI label visible.",
            "Ask before recording; never use the avatar to impersonate a real person.",
        ],
        "disclosure": "Hello, I am {name}, an AI-generated avatar.",
    },
}


def list_meeting_presets() -> list[dict[str, Any]]:
    return [
        {
            "id": preset_id,
            "platform": data["platform"],
            "camera_source": data["camera_source"],
            "steps": list(data["steps"]),
            "disclosure_template": data["disclosure"],
            "visible_ai_label_required": True,
            "spoken_disclosure_required": True,
        }
        for preset_id, data in MEETING_PRESETS.items()
    ]


def build_meeting_kit(
    *,
    studio_url: str,
    platform: str,
    persona_name: str = "Avatar",
    label: str = "AI-generated",
    width: int = 1080,
    height: int = 1920,
) -> dict[str, Any]:
    """Build a meeting kit: labelled identity, spoken disclosure and OBS scene."""
    key = platform.strip().lower()
    if key not in MEETING_PRESETS:
        raise ValueError(f"platform must be one of {', '.join(sorted(MEETING_PRESETS))}")
    overlay = build_obs_scene_collection(
        studio_url=studio_url,
        persona_name=persona_name,
        label=label,
        width=width,
        height=height,
    )
    preset = MEETING_PRESETS[key]
    name = overlay["persona_name"]
    badge = overlay["ai_label"]
    display_name = f"{name} ({badge})"[:80]
    disclosure = preset["disclosure"].format(name=name)
    return {
        "platform": key,
        "platform_name": preset["platform"],
        "persona_name": name,
        "ai_label": badge,
        "meeting_identity": {
            "display_name": display_name,
            "spoken_disclosure": disclosure,
            "visible_ai_label_required": True,
            "spoken_disclosure_required": True,
            "identity_flows": [
                "Set the meeting display name to the labelled AI identity.",
                "Start the OBS Virtual Camera and select it in the meeting app.",
                "Read the spoken disclosure aloud before the first reply.",
                "Keep the overlay AI label visible for the entire session.",
                "Stop the virtual camera and say goodbye when the meeting ends.",
            ],
        },
        "steps": list(preset["steps"]),
        "camera_source": preset["camera_source"],
        "scene_collection": overlay["scene_collection"],
        "overlay_url": overlay["overlay_url"],
        "overlay_path": overlay["overlay_path"],
        "guide": list(preset["steps"]) + list(OVERLAY_GUIDE),
    }
