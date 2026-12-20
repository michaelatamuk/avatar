from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def _settings(tmp_path: Path, **overrides: object) -> Settings:
    values: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "_env_file": None,
    }
    values.update(overrides)
    return Settings(**values)  # type: ignore[arg-type]


def test_shorts_plan_captions_and_render_fallback(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr("avatar.services.shorts._ffmpeg_binary", lambda settings: "")
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/shorts/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["ffmpeg_available"] is False
        assert "not found" in body["note"].lower()

        created = client.post(
            "/api/shorts/projects",
            data={"title": "Long talk", "duration_seconds": "120"},
            files={"media": ("talk.mp4", b"fake-mp4-bytes", "video/mp4")},
        )
        assert created.status_code == 201
        project = created.json()
        project_id = project["id"]
        assert project["id"].startswith("sh-")
        assert project["title"] == "Long talk"
        assert project["ffmpeg_available"] is False
        assert "offline" in project["note"]
        media = client.get(project["media_url"])
        assert media.status_code == 200
        assert media.headers["content-type"] == "video/mp4"
        assert media.content == b"fake-mp4-bytes"

        clip = client.post(
            f"/api/shorts/projects/{project_id}/clips",
            json={
                "title": "Opening hook",
                "start_seconds": 10,
                "end_seconds": 25,
                "caption": "Here is the one idea that changed everything.",
            },
        )
        assert clip.status_code == 201
        clip_body = clip.json()
        assert clip_body["order"] == 1
        assert clip_body["rendered"] is False
        second = client.post(
            f"/api/shorts/projects/{project_id}/clips",
            json={"title": "Early moment", "start_seconds": 2, "end_seconds": 6},
        )
        assert second.status_code == 201
        after = client.get(f"/api/shorts/projects/{project_id}").json()
        assert [item["title"] for item in after["clips"]] == ["Early moment", "Opening hook"]
        assert [item["order"] for item in after["clips"]] == [1, 2]

        updated = client.put(
            f"/api/shorts/projects/{project_id}/clips/{clip_body['id']}",
            json={"end_seconds": 30, "caption": "Updated caption."},
        )
        assert updated.status_code == 200
        assert updated.json()["end_seconds"] == 30
        assert (
            client.post(
                f"/api/shorts/projects/{project_id}/clips",
                json={"title": "Bad", "start_seconds": 5, "end_seconds": 4},
            ).status_code
            == 422
        )
        assert (
            client.put(
                f"/api/shorts/projects/{project_id}/clips/{clip_body['id']}",
                json={"title": " "},
            ).status_code
            == 422
        )

        plan = client.get(project["plan_url"])
        assert plan.status_code == 200
        assert plan.headers["content-type"].startswith("application/json")
        assert plan.json()["format"] == "avatar-shorts-plan-v1"
        assert len(plan.json()["project"]["clips"]) == 2
        srt = client.get(project["srt_url"])
        assert srt.status_code == 200
        assert "00:00:10,000 --> 00:00:30,000" in srt.text
        assert "Updated caption." in srt.text
        csv_export = client.get(f"/api/shorts/projects/{project_id}/export?format=csv")
        assert csv_export.status_code == 200
        assert csv_export.headers["content-type"].startswith("text/csv")
        assert "attachment" in csv_export.headers["content-disposition"]
        csv_lines = csv_export.text.strip().splitlines()
        assert csv_lines[0] == "order,start_seconds,end_seconds,title,caption,rendered"
        assert len(csv_lines) == 3
        assert "Updated caption." in csv_export.text
        assert client.get(f"/api/shorts/projects/{project_id}/export?format=pdf").status_code == 422

        render = client.post(f"/api/shorts/projects/{project_id}/clips/{clip_body['id']}/render")
        assert render.status_code == 422
        assert "ffmpeg" in render.json()["detail"].lower()
        assert (
            client.get(f"/api/shorts/projects/{project_id}/clips/{clip_body['id']}/render").status_code
            == 404
        )

        bad_type = client.post(
            "/api/shorts/projects",
            files={"media": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_type.status_code == 415
        empty = client.post(
            "/api/shorts/projects",
            files={"media": ("empty.mp4", b"", "video/mp4")},
        )
        assert empty.status_code == 400

        assert client.delete(f"/api/shorts/projects/{project_id}/clips/{clip_body['id']}").status_code == 204
        assert len(client.get(f"/api/shorts/projects/{project_id}").json()["clips"]) == 1
        assert client.delete(f"/api/shorts/projects/{project_id}").status_code == 204
        assert client.get(project["media_url"]).status_code == 404
        assert client.get(f"/api/shorts/projects/{project_id}").status_code == 404


def test_shorts_render_with_local_ffmpeg(tmp_path: Path, monkeypatch) -> None:
    def fake_run(command, capture_output, timeout, check):
        target = Path(command[-1])
        target.write_bytes(b"fake-shorts-mp4")

        class Result:
            returncode = 0
            stderr = b""

        return Result()

    monkeypatch.setattr("avatar.services.shorts._ffmpeg_binary", lambda settings: "ffmpeg")
    monkeypatch.setattr("avatar.services.shorts.subprocess.run", fake_run)
    with TestClient(create_app(_settings(tmp_path))) as client:
        assert client.get("/api/shorts/info").json()["ffmpeg_available"] is True
        project = client.post(
            "/api/shorts/projects",
            data={"title": "Talk"},
            files={"media": ("talk.mp4", b"fake", "video/mp4")},
        ).json()
        clip = client.post(
            f"/api/shorts/projects/{project['id']}/clips",
            json={"title": "Hook", "start_seconds": 1, "end_seconds": 5, "caption": "Hello"},
        ).json()
        rendered = client.post(
            f"/api/shorts/projects/{project['id']}/clips/{clip['id']}/render"
        )
        assert rendered.status_code == 200
        body = rendered.json()
        assert body["rendered"] is True
        assert body["render_bytes"] == len(b"fake-shorts-mp4")
        assert body["render_url"].endswith("/render")
        download = client.get(body["render_url"])
        assert download.status_code == 200
        assert download.headers["content-type"] == "video/mp4"
        assert download.content == b"fake-shorts-mp4"
        assert body["render_url"] in client.get(project["plan_url"]).text


def test_shorts_transcribe_suggests_estimated_clips(tmp_path: Path) -> None:
    from avatar.api import get_voice

    class FakeVoice:
        configured = True

        def transcribe(self, data: bytes, filename: str, content_type: str) -> dict[str, object]:
            assert data == b"fake-speech-audio"
            assert filename == "talk.wav"
            assert content_type == "audio/wav"
            return {
                "text": "We agreed to launch on Friday. Mara will send the invite list to everyone.",
                "language": "en",
                "duration_seconds": 12.0,
            }

    app = create_app(_settings(tmp_path))
    app.dependency_overrides[get_voice] = lambda: FakeVoice()
    with TestClient(app) as client:
        project = client.post(
            "/api/shorts/projects",
            data={"title": "Weekly sync"},
            files={"media": ("talk.wav", b"fake-speech-audio", "audio/wav")},
        ).json()
        assert project["transcript"] == ""
        assert project["suggestions"] == []
        response = client.post(f"/api/shorts/projects/{project['id']}/transcribe")
        assert response.status_code == 200
        body = response.json()
        assert body["transcript_language"] == "en"
        assert "launch on Friday" in body["transcript"]
        suggestions = body["suggestions"]
        assert len(suggestions) == 2
        assert suggestions[0]["id"].startswith("shs-")
        assert suggestions[0]["title"].startswith("We agreed to launch")
        assert suggestions[0]["start_seconds"] == 0.0
        assert 0 < suggestions[0]["end_seconds"] < suggestions[1]["end_seconds"] <= 12.0
        assert suggestions[1]["caption"].startswith("Mara will send")
        assert suggestions[1]["end_seconds"] == 12.0
        # Suggestions are plans; the user still adds them as clips explicitly
        assert client.get(f"/api/shorts/projects/{project['id']}").json()["clips"] == []

        added = client.post(
            f"/api/shorts/projects/{project['id']}/clips",
            json={
                "title": suggestions[0]["title"],
                "start_seconds": suggestions[0]["start_seconds"],
                "end_seconds": suggestions[0]["end_seconds"],
                "caption": suggestions[0]["caption"],
                "suggestion_id": suggestions[0]["id"],
            },
        )
        assert added.status_code == 201
        assert added.json()["order"] == 1
        remaining = client.get(f"/api/shorts/projects/{project['id']}").json()["suggestions"]
        assert [item["id"] for item in remaining] == [suggestions[1]["id"]]
        assert client.post("/api/shorts/projects/short-missing/transcribe").status_code == 404

        cleared = client.delete(f"/api/shorts/projects/{project['id']}/suggestions")
        assert cleared.status_code == 200
        assert cleared.json()["suggestions"] == []
        # The manually added clip stays; only pending suggestions are dismissed.
        assert len(cleared.json()["clips"]) == 1
        assert cleared.json()["transcript"].startswith("We agreed to launch")
        assert (
            client.delete("/api/shorts/projects/short-missing/suggestions").status_code == 404
        )
    app.dependency_overrides.clear()


def test_shorts_import_srt_as_clip_suggestions(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/shorts/projects",
            data={"title": "Captioned talk"},
            files={"media": ("talk.mp4", b"fake-mp4-bytes", "video/mp4")},
        )
        assert created.status_code == 201
        project_id = created.json()["id"]
        srt = (
            "1\n00:00:02,000 --> 00:00:06,500\nWe agreed to launch on Friday.\n\n"
            "2\n00:00:08,000 --> 00:00:11,000\nMara will send the invite list.\n"
        )
        imported = client.post(
            f"/api/shorts/projects/{project_id}/suggestions/import-srt",
            json={"srt": srt},
        )
        assert imported.status_code == 200
        body = imported.json()
        assert body["clips"] == []
        suggestions = body["suggestions"]
        assert [item["order"] for item in suggestions] == [1, 2]
        assert suggestions[0]["id"].startswith("shs-")
        assert suggestions[0]["title"].startswith("We agreed to launch")
        assert suggestions[0]["start_seconds"] == 2.0
        assert suggestions[0]["end_seconds"] == 6.5
        assert suggestions[1]["caption"] == "Mara will send the invite list."
        assert suggestions[1]["title"] == "Mara will send the invite list."

        replaced = client.post(
            f"/api/shorts/projects/{project_id}/suggestions/import-srt",
            json={"srt": "1\n00:00:20,000 --> 00:00:24,000\nOnly moment.\n"},
        )
        assert replaced.status_code == 200
        assert [item["title"] for item in replaced.json()["suggestions"]] == ["Only moment."]
        assert (
            client.post(
                f"/api/shorts/projects/{project_id}/suggestions/import-srt",
                json={"srt": "not a subtitle file"},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/shorts/projects/sh-missing/suggestions/import-srt",
                json={"srt": "1\n00:00:01,000 --> 00:00:02,000\nHi.\n"},
            ).status_code
            == 404
        )
