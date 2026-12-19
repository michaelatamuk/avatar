from __future__ import annotations

import hashlib
import io
import json
import time
import zipfile
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.provenance import verify_manifest_signature


class FakeVideoVoice:
    def __init__(self) -> None:
        self.calls: list[str] = []

    def synthesize(self, text: str, **kwargs: object) -> bytes:
        self.calls.append(text)
        if "FAIL" in text:
            raise RuntimeError("worker offline")
        return b"RIFFwav"

    def lipsync(self, *args: object, **kwargs: object) -> bytes:
        return b"\x00\x00\x00\x18ftypmp42video"


def _client(tmp_path: Path) -> tuple[TestClient, Settings, FakeVideoVoice]:
    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        _env_file=None,  # type: ignore[call-arg]
    )
    voice = FakeVideoVoice()
    app = create_app(settings, voice=voice)  # type: ignore[arg-type]
    return TestClient(app), settings, voice


def _png_bytes(
    size: tuple[int, int] = (320, 480), color: tuple[int, int, int] = (90, 140, 200)
) -> bytes:
    image = Image.new("RGB", size, color)
    out = io.BytesIO()
    image.save(out, format="PNG")
    return out.getvalue()


def _persona_with_photo(client: TestClient, size: tuple[int, int] = (320, 480)) -> str:
    persona = client.get("/api/personas").json()[0]
    uploaded = client.post(
        f"/api/personas/{persona['id']}/photo",
        files={"photo": ("face.png", _png_bytes(size), "image/png")},
    )
    assert uploaded.status_code == 200
    return str(persona["id"])


def _queue_job(client: TestClient, persona_id: str, script: str, **extra: object) -> str:
    payload: dict[str, object] = {
        "persona_id": persona_id,
        "title": extra.pop("title", script[:40]),
        "script": script,
        "language": "en",
    }
    payload.update(extra)
    created = client.post("/api/presenter/jobs", json=payload)
    assert created.status_code == 201, created.text
    return str(created.json()["id"])


def _wait_job(client: TestClient, job_id: str, status: str = "ready") -> dict[str, object]:
    deadline = time.time() + 8
    current = client.get(f"/api/presenter/jobs/{job_id}").json()
    while current["status"] != status and time.time() < deadline:
        if current["status"] == "failed" and status != "failed":
            break
        time.sleep(0.05)
        current = client.get(f"/api/presenter/jobs/{job_id}").json()
    assert current["status"] == status, current
    return current


def _stop(client: TestClient) -> None:
    client.app.state.render_queue.stop()  # type: ignore[attr-defined]
    client.close()


def test_thumbnail_poster_fallback_aspects_cache_and_delete(tmp_path: Path) -> None:
    client, settings, _voice = _client(tmp_path)
    try:
        persona_id = _persona_with_photo(client)

        vertical_id = _queue_job(
            client, persona_id, "Vertical hello.", title="Vertical clip", aspect="9:16"
        )
        vertical = _wait_job(client, vertical_id)
        assert vertical["thumbnail_url"] == f"/api/presenter/jobs/{vertical_id}/thumbnail"
        thumb_path = settings.home / "renders" / f"{vertical_id}.jpg"
        assert not thumb_path.exists()

        response = client.get(f"/api/presenter/jobs/{vertical_id}/thumbnail")
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("image/jpeg")
        assert response.content.startswith(b"\xff\xd8\xff")
        assert len(response.content) > 500
        with Image.open(io.BytesIO(response.content)) as image:
            assert image.size == (360, 640)
        assert thumb_path.is_file()
        first_mtime = thumb_path.stat().st_mtime_ns

        cached = client.get(f"/api/presenter/jobs/{vertical_id}/thumbnail")
        assert cached.status_code == 200
        assert cached.content == response.content
        assert thumb_path.stat().st_mtime_ns == first_mtime

        refreshed = client.get(f"/api/presenter/jobs/{vertical_id}/thumbnail?refresh=true")
        assert refreshed.status_code == 200
        assert refreshed.content.startswith(b"\xff\xd8\xff")

        wide_id = _queue_job(client, persona_id, "Wide hello.", title="Wide clip", aspect="16:9")
        _wait_job(client, wide_id)
        wide = client.get(f"/api/presenter/jobs/{wide_id}/thumbnail")
        assert wide.status_code == 200
        with Image.open(io.BytesIO(wide.content)) as image:
            assert image.size == (640, 360)

        original_id = _queue_job(client, persona_id, "Original frame.", title="Original clip")
        _wait_job(client, original_id)
        original = client.get(f"/api/presenter/jobs/{original_id}/thumbnail")
        assert original.status_code == 200
        with Image.open(io.BytesIO(original.content)) as image:
            assert image.size == (320, 480)

        deleted = client.delete(f"/api/presenter/jobs/{vertical_id}")
        assert deleted.status_code == 204
        assert not thumb_path.exists()
    finally:
        _stop(client)


def test_thumbnail_conflicts_and_job_subtitles(tmp_path: Path) -> None:
    client, settings, _voice = _client(tmp_path)
    try:
        persona_id = _persona_with_photo(client)
        failed_id = _queue_job(client, persona_id, "FAIL this render", title="Broken clip")
        failed = _wait_job(client, failed_id, status="failed")
        assert failed["thumbnail_url"] is None

        not_ready = client.get(f"/api/presenter/jobs/{failed_id}/thumbnail")
        assert not_ready.status_code == 409
        assert "failed" in not_ready.json()["detail"].lower()
        assert client.get("/api/presenter/jobs/missing/thumbnail").status_code == 404

        srt = client.get(f"/api/presenter/jobs/{failed_id}/subtitles?format=srt")
        assert srt.status_code == 200
        assert srt.headers["content-type"].startswith("application/x-subrip")
        assert "attachment" in srt.headers["content-disposition"]
        assert srt.headers["content-disposition"].endswith(f'{failed_id[:6]}.srt"')
        assert "1\n00:00:00,000 --> " in srt.text
        assert "FAIL this render" in srt.text

        vtt = client.get(f"/api/presenter/jobs/{failed_id}/subtitles?format=vtt")
        assert vtt.status_code == 200
        assert vtt.headers["content-type"].startswith("text/vtt")
        assert vtt.headers["content-disposition"].endswith(f'{failed_id[:6]}.vtt"')
        assert vtt.text.startswith("WEBVTT\n\n")
        assert "-->" in vtt.text and "FAIL this render" in vtt.text

        default_fmt = client.get(f"/api/presenter/jobs/{failed_id}/subtitles")
        assert default_fmt.status_code == 200
        assert default_fmt.text == srt.text

        bad = client.get(f"/api/presenter/jobs/{failed_id}/subtitles?format=txt")
        assert bad.status_code == 422
        assert client.get("/api/presenter/jobs/missing/subtitles").status_code == 404
        assert not (settings.home / "renders" / f"{failed_id}.jpg").exists()
    finally:
        _stop(client)


def test_batch_export_pack_contains_videos_thumbnails_subtitles_and_manifest(
    tmp_path: Path,
) -> None:
    client, settings, _voice = _client(tmp_path)
    try:
        persona_id = _persona_with_photo(client)
        first_id = _queue_job(
            client,
            persona_id,
            "Hello from the pack. This is the first clip!",
            title="Launch: part 1.",
            aspect="9:16",
            captions="burned",
        )
        second_id = _queue_job(
            client, persona_id, "Second clip here.", title="Wrap up", aspect="16:9"
        )
        first = _wait_job(client, first_id)
        second = _wait_job(client, second_id)
        first_video = client.get(str(first["video_url"])).content
        second_video = client.get(str(second["video_url"])).content

        response = client.post("/api/presenter/export", json={"job_ids": [first_id, second_id]})
        assert response.status_code == 200
        assert response.headers["content-type"] == "application/zip"
        disposition = response.headers["content-disposition"]
        assert "attachment" in disposition
        assert disposition.startswith('attachment; filename="presenter-export-')
        assert disposition.endswith('.zip"')

        first_base = f"01-Launch-part-1-{first_id[:6]}"
        second_base = f"02-Wrap-up-{second_id[:6]}"
        with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
            names = set(archive.namelist())
            expected = {
                f"videos/{first_base}.mp4",
                f"videos/{second_base}.mp4",
                f"thumbnails/{first_base}.jpg",
                f"thumbnails/{second_base}.jpg",
                f"subtitles/{first_base}.srt",
                f"subtitles/{first_base}.vtt",
                f"subtitles/{second_base}.srt",
                f"subtitles/{second_base}.vtt",
                f"provenance/{first_base}.json",
                f"provenance/{second_base}.json",
                "manifest.json",
            }
            assert expected <= names
            assert archive.read(f"videos/{first_base}.mp4") == first_video
            assert archive.read(f"videos/{second_base}.mp4") == second_video
            assert archive.read(f"thumbnails/{first_base}.jpg").startswith(b"\xff\xd8\xff")
            assert archive.read(f"thumbnails/{second_base}.jpg").startswith(b"\xff\xd8\xff")

            srt = archive.read(f"subtitles/{first_base}.srt").decode("utf-8")
            assert srt.startswith("1\n00:00:00,000 --> ")
            assert "Hello from the pack." in srt
            vtt = archive.read(f"subtitles/{first_base}.vtt").decode("utf-8")
            assert vtt.startswith("WEBVTT\n\n")
            assert "-->" in vtt
            assert "Second clip here." in archive.read(f"subtitles/{second_base}.srt").decode(
                "utf-8"
            )

            provenance = json.loads(archive.read(f"provenance/{first_base}.json").decode("utf-8"))
            assert provenance["label"] == "AI-generated content"
            assert provenance["render"]["job_id"] == first_id
            assert provenance["content"]["aspect"] == "9:16"
            assert verify_manifest_signature(provenance, settings)[0] is True

            manifest = json.loads(archive.read("manifest.json").decode("utf-8"))
            assert manifest["label"] == "AI-generated content"
            assert manifest["app"]["name"] == "Avatar"
            assert manifest["include_video"] is True
            assert manifest["count"] == 2
            assert manifest["files"] == sorted(names - {"manifest.json"})
            assert [entry["id"] for entry in manifest["jobs"]] == [first_id, second_id]
            first_entry, second_entry = manifest["jobs"]
            assert first_entry["title"] == "Launch: part 1."
            assert first_entry["aspect"] == "9:16"
            assert first_entry["captions"] == "burned"
            assert first_entry["persona"]["id"] == persona_id
            assert first_entry["video"] == {
                "path": f"videos/{first_base}.mp4",
                "bytes": len(first_video),
                "sha256": hashlib.sha256(first_video).hexdigest(),
            }
            assert first_entry["thumbnail"]["path"] == f"thumbnails/{first_base}.jpg"
            assert first_entry["thumbnail"]["bytes"] > 0
            assert first_entry["subtitles"] == {
                "srt": f"subtitles/{first_base}.srt",
                "vtt": f"subtitles/{first_base}.vtt",
            }
            assert first_entry["provenance"] == f"provenance/{first_base}.json"
            assert second_entry["aspect"] == "16:9"
            assert second_entry["captions"] == "none"

        # Duplicate ids collapse; include_video=false skips the large video files.
        no_video = client.post(
            "/api/presenter/export",
            json={"job_ids": [first_id, first_id], "include_video": False},
        )
        assert no_video.status_code == 200
        with zipfile.ZipFile(io.BytesIO(no_video.content)) as archive:
            assert not any(name.startswith("videos/") for name in archive.namelist())
            manifest = json.loads(archive.read("manifest.json").decode("utf-8"))
            assert manifest["include_video"] is False
            assert manifest["count"] == 1
            assert manifest["jobs"][0]["video"] is None
            assert f"thumbnails/{first_base}.jpg" in archive.namelist()

        audit = client.get("/api/audit").json()
        exported = [entry for entry in audit if entry["event"] == "presenter_exported"]
        assert exported
        assert any(entry["job_ids"] == [first_id, second_id] for entry in exported)
        assert exported[0]["job_ids"] == [first_id]
        assert exported[0]["include_video"] is False
    finally:
        _stop(client)


def test_export_validation_and_missing_video_handling(tmp_path: Path) -> None:
    client, settings, _voice = _client(tmp_path)
    try:
        persona_id = _persona_with_photo(client)
        ready_id = _queue_job(client, persona_id, "Ready clip.", title="Ready clip")
        failed_id = _queue_job(client, persona_id, "FAIL please", title="Broken clip")
        _wait_job(client, ready_id)
        _wait_job(client, failed_id, status="failed")

        assert client.post("/api/presenter/export", json={"job_ids": []}).status_code == 422
        too_many = client.post("/api/presenter/export", json={"job_ids": [ready_id] * 11})
        assert too_many.status_code == 422
        unknown = client.post("/api/presenter/export", json={"job_ids": ["missing"]})
        assert unknown.status_code == 404
        not_ready = client.post("/api/presenter/export", json={"job_ids": [ready_id, failed_id]})
        assert not_ready.status_code == 409
        assert "failed" in not_ready.json()["detail"].lower()

        video_path = settings.home / "renders" / f"{ready_id}.mp4"
        video_path.unlink()
        missing_video = client.post("/api/presenter/export", json={"job_ids": [ready_id]})
        assert missing_video.status_code == 404
        assert "rendered video not found" in missing_video.json()["detail"].lower()
        without_video = client.post(
            "/api/presenter/export",
            json={"job_ids": [ready_id], "include_video": False},
        )
        assert without_video.status_code == 200
        thumb = client.get(f"/api/presenter/jobs/{ready_id}/thumbnail")
        assert thumb.status_code == 200
        assert thumb.content.startswith(b"\xff\xd8\xff")
    finally:
        _stop(client)
