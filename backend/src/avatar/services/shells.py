"""Desktop/mobile shell descriptors and scaffold checks (G10)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from avatar.config import Settings

REPO_ROOT = Path(__file__).resolve().parents[4]


def _exists(relative: str) -> bool:
    return (REPO_ROOT / relative).is_file()


def shell_config(settings: Settings) -> dict[str, Any]:
    del settings
    desktop_files = [
        "shells/tauri/package.json",
        "shells/tauri/src-tauri/Cargo.toml",
        "shells/tauri/src-tauri/tauri.conf.json",
        "shells/tauri/src-tauri/src/main.rs",
    ]
    mobile_files = [
        "shells/capacitor/package.json",
        "shells/capacitor/capacitor.config.ts",
        "shells/capacitor/www/index.html",
    ]
    return {
        "desktop": {
            "id": "tauri",
            "framework": "Tauri 2",
            "reuses": "PWA build (web/dist)",
            "scaffold_path": "shells/tauri",
            "scaffold_present": all(_exists(path) for path in desktop_files),
            "files": desktop_files,
            "features": {
                "tray": True,
                "global_hotkey": True,
                "desktop_pet_window": True,
                "signed_auto_update": True,
                "updater_public_key_env": "AVATAR_UPDATE_PUBKEY",
            },
            "webviews_targeted": ["windows-webview2", "macos-wkwebview", "linux-webkitgtk"],
            "webviews_tested": [],
            "build_verified": False,
            "requires_toolchain": ["node", "npm", "rust/cargo"],
        },
        "mobile": {
            "id": "capacitor",
            "framework": "Capacitor",
            "reuses": "PWA / H5 bundle",
            "scaffold_path": "shells/capacitor",
            "scaffold_present": all(_exists(path) for path in mobile_files),
            "files": mobile_files,
            "features": {
                "android_shell": True,
                "ios_shell": True,
                "pwa_assets": True,
                "ios_background_audio": "deferred_to_native_audio_session",
            },
            "requires_toolchain": ["node", "npm", "android-studio", "xcode"],
            "build_verified": False,
        },
        "note": (
            "Shells are scaffolded to reuse the PWA; signing keys/toolchains are "
            "operator-supplied. OS webview builds were not run in this environment."
        ),
    }
