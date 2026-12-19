from __future__ import annotations

import hashlib
from pathlib import Path
from urllib.parse import unquote

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.presenter import preview_excerpt
from avatar.services.provenance import extract_manifest_from_mp4, verify_manifest_signature
from avatar.services.voice import VoiceUnavailable

FAKE_VIDEO = b"\x00\x00\x00\x18ftypmp42preview"


class FakeVideoVoice:
    def __init__(self) -> None:
        self.calls: list[str] = []
        self.synthesize_kwargs: list[dict[str, object]] = []
        self.lipsync_kwargs: list[dict[str, object]] = []
        self.fail = False

    def synthesize(self, text: str, **kwargs: object) -> bytes:
        if self.fail:
            raise VoiceUnavailable("voice worker offline")
        self.calls.append(text)
        self.synthesize_kwargs.append(dict(kwargs))
        return b"RIFFwav"

    def lipsync(self, *args: object, **kwargs: object) -> bytes:
        self.lipsync_kwargs.append(dict(kwargs))
        return FAKE_VIDEO


def _settings(tmp_path: Path, name: str = "home", **extra: object) -> Settings:
    values: dict[str, object] = {
        "home": tmp_path / name,
        "llm_provider": "mock",
        "_env_file": None,
    }
    values.update(extra)
    return Settings(**values)  # type: ignore[arg-type]


def _client(tmp_path: Path, **extra: object) -> tuple[TestClient, Settings, FakeVideoVoice]:
    settings = _settings(tmp_path, **extra)
    voice = FakeVideoVoice()
    app = create_app(settings, voice=voice)  # type: ignore[arg-type]
    return TestClient(app), settings, voice


def _persona_with_photo(client: TestClient) -> str:
    persona = client.get("/api/personas").json()[0]
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 16
    uploaded = client.post(
        f"/api/personas/{persona['id']}/photo",
        files={"photo": ("face.png", png, "image/png")},
    )
    assert uploaded.status_code == 200
    return str(persona["id"])


def test_preview_excerpt_trims_markdown_urls_and_respects_limits() -> None:
    assert (
        preview_excerpt(
            "Hello everyone, welcome to the quarterly update. This is a much longer script."
        )
        == "Hello everyone, welcome to the quarterly update."
    )
    assert (
        preview_excerpt("Hi. Welcome back to the show, today we talk about something long.")
        == "Hi. Welcome back to the show, today we"
    )
    assert preview_excerpt("# Title\n\n**Hello** there, this is a *test* script.") == (
        "Title Hello there, this is a test script."
    )
    assert preview_excerpt("First second third fourth,") == "First second third fourth"
    assert (
        preview_excerpt("Visit https://example.com/very/long/path now and listen to this.")
        == "Visit now and listen to this."
    )
    assert preview_excerpt("one two three four five six seven eight nine") == (
        "one two three four five six seven eight"
    )
    assert preview_excerpt("word " * 30) == "word word word word word word word word"
    assert len(preview_excerpt("x" * 100)) == 72
    assert preview_excerpt("   \n\t ") == ""
    assert preview_excerpt("# --- ***") == ""

    # CJK scripts have no spaces: cut at a short sentence or a small character budget.
    assert (
        preview_excerpt("大家好，欢迎来到今天的节目。这是一段非常长的介绍内容，不应该全部念出来。")
        == "大家好，欢迎来到今天的节目。"
    )
    long_cjk = preview_excerpt("今天我们来聊一聊这个非常非常长的主题没有任何标点符号")
    assert 0 < len(long_cjk) <= 16
    assert not long_cjk.endswith(("，", ",", "："))


def test_presenter_preview_renders_inline_video_with_manifest(tmp_path: Path) -> None:
    client, settings, voice = _client(tmp_path)
    try:
        persona_id = _persona_with_photo(client)
        script = (
            "Hello everyone, welcome to the quarterly update. This second sentence is much "
            "longer and must not be spoken in the preview."
        )
        response = client.post(
            "/api/presenter/preview",
            json={
                "persona_id": persona_id,
                "script": script,
                "style": "warm",
                "language": "en",
                "aspect": "9:16",
                "captions": "burned",
            },
        )
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("video/mp4")
        assert response.headers["content-disposition"].startswith("inline;")
        assert "presenter-preview.mp4" in response.headers["content-disposition"]
        assert response.headers["cache-control"] == "no-store"
        excerpt = "Hello everyone, welcome to the quarterly update."
        assert unquote(response.headers["x-avatar-preview-text"]) == excerpt
        assert response.content.startswith(FAKE_VIDEO)

        assert voice.calls == [excerpt]
        assert voice.synthesize_kwargs[-1]["language"] == "en"
        assert voice.lipsync_kwargs[-1]["aspect"] == "9:16"
        captions = voice.lipsync_kwargs[-1]["captions"]
        assert isinstance(captions, list) and " ".join(captions) == excerpt

        extracted = extract_manifest_from_mp4(response.content)
        assert extracted is not None
        manifest = extracted[0]
        assert manifest["label"] == "AI-generated content"
        assert manifest["content"]["type"] == "presenter_preview"
        assert manifest["content"]["id"].startswith("preview-")
        assert manifest["content"]["sha256"] == hashlib.sha256(FAKE_VIDEO).hexdigest()
        assert manifest["content"]["aspect"] == "9:16"
        assert manifest["content"]["captions"] == "burned"
        assert manifest["layers"]["visible_mark"]["burned_in"] is True
        assert manifest["layers"]["audio_watermark"]["embedded"] is False
        assert manifest["layers"]["manifest"]["embedded_in"] == "mp4 uuid box"
        assert verify_manifest_signature(manifest, settings)[0] is True

        # A preview is inline only: it never creates a render job.
        assert client.get("/api/presenter/jobs").json() == []

        # Default framing and auto language: Cyrillic script resolves to Russian.
        second = client.post(
            "/api/presenter/preview",
            json={
                "persona_id": persona_id,
                "script": "Привет, это короткий предпросмотр ролика.",
                "language": "auto",
            },
        )
        assert second.status_code == 200
        assert unquote(second.headers["x-avatar-preview-text"]) == (
            "Привет, это короткий предпросмотр ролика."
        )
        assert voice.synthesize_kwargs[-1]["language"] == "ru"
        assert "aspect" not in voice.lipsync_kwargs[-1]
        assert "captions" not in voice.lipsync_kwargs[-1]
        assert (
            client.post(
                "/api/presenter/preview",
                json={"persona_id": "missing", "script": "Hello there."},
            ).status_code
            == 404
        )
    finally:
        client.close()


def test_presenter_preview_validation_moderation_and_worker_errors(tmp_path: Path) -> None:
    client, _settings_value, voice = _client(tmp_path)
    try:
        persona = client.get("/api/personas").json()[0]
        no_photo = client.post(
            "/api/presenter/preview",
            json={"persona_id": persona["id"], "script": "Hello there."},
        )
        assert no_photo.status_code == 400
        assert "photo" in no_photo.json()["detail"].lower()

        persona_id = _persona_with_photo(client)
        for script in ("   ", "# --- ***"):
            empty = client.post(
                "/api/presenter/preview",
                json={"persona_id": persona_id, "script": script},
            )
            assert empty.status_code == 422
            assert "empty" in empty.json()["detail"].lower()
        assert (
            client.post(
                "/api/presenter/preview",
                json={"persona_id": persona_id, "script": "x" * 8001},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/presenter/preview",
                json={"persona_id": persona_id, "script": "Hello.", "aspect": "4:3"},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/presenter/preview",
                json={"persona_id": persona_id, "script": "Hello.", "captions": "always"},
            ).status_code
            == 422
        )
        assert voice.calls == []

        voice.fail = True
        unavailable = client.post(
            "/api/presenter/preview",
            json={"persona_id": persona_id, "script": "Hello from the preview."},
        )
        assert unavailable.status_code == 503
        assert "offline" in unavailable.json()["detail"].lower()
        voice.fail = False
        assert voice.calls == []
    finally:
        client.close()

    moderated_client, _mod_settings, moderated_voice = _client(
        tmp_path, name="moderated", moderation_blocklist="forbiddenphrase"
    )
    try:
        persona_id = _persona_with_photo(moderated_client)
        blocked = moderated_client.post(
            "/api/presenter/preview",
            json={
                "persona_id": persona_id,
                "script": "This preview contains forbiddenphrase in it.",
            },
        )
        assert blocked.status_code == 422
        assert moderated_voice.calls == []
        audit = moderated_client.get("/api/audit").json()
        events = [
            entry
            for entry in audit
            if entry["event"] == "moderation_blocked" and entry.get("source") == "presenter_preview"
        ]
        assert events and events[0]["category"] == "custom_blocklist"
    finally:
        moderated_client.close()
