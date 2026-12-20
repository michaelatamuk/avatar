from __future__ import annotations

import io
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

from avatar.config import Settings
from avatar.app import create_app
from avatar.services import look as look_service


def _settings(tmp_path: Path, **overrides: object) -> Settings:
    values: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "_env_file": None,
    }
    values.update(overrides)
    return Settings(**values)  # type: ignore[arg-type]


def _png_bytes(color: tuple[int, int, int] = (240, 230, 210), size: tuple[int, int] = (24, 18)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, color).save(buffer, format="PNG")
    return buffer.getvalue()


def _sound_clip(client: TestClient) -> dict[str, object]:
    response = client.post(
        "/api/sound/clips",
        json={"title": "Rain bed", "preset": "rain", "duration": 1},
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_language_lesson_builder_from_deck(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        assert client.post("/api/language/decks/lng-missing/lessons").status_code == 404
        deck = client.post(
            "/api/language/decks",
            json={"title": "Travel Spanish", "language": "es", "level": "beginner"},
        ).json()
        empty = client.post(f"/api/language/decks/{deck['id']}/lessons")
        assert empty.status_code == 422
        assert "phrase" in empty.json()["detail"].lower()

        client.post(
            f"/api/language/decks/{deck['id']}/phrases",
            json={"source": "Good morning", "target": "Buenos dias"},
        )
        client.post(
            f"/api/language/decks/{deck['id']}/phrases",
            json={"source": "How are you?", "target": "Como estas?"},
        )
        client.post(
            f"/api/language/decks/{deck['id']}/phrases",
            json={"source": "Thank you", "target": "Gracias"},
        )
        built = client.post(f"/api/language/decks/{deck['id']}/lessons")
        assert built.status_code == 200, built.text
        lesson = built.json()
        assert lesson["deck_id"] == deck["id"]
        assert "Travel Spanish" in lesson["title"]
        assert 3 <= len(lesson["steps"]) <= 5
        assert lesson["step_count"] == len(lesson["steps"])
        kinds = [step["kind"] for step in lesson["steps"]]
        assert "phrase" in kinds and "quiz" in kinds
        phrase_steps = [step for step in lesson["steps"] if step["kind"] == "phrase"]
        assert any(step["target"] == "Buenos dias" for step in phrase_steps)
        quiz_steps = [step for step in lesson["steps"] if step["kind"] == "quiz"]
        assert quiz_steps[0]["question"]
        assert 0 <= quiz_steps[0]["answer_index"] < len(quiz_steps[0]["options"])
        assert quiz_steps[0]["options"][quiz_steps[0]["answer_index"]] == quiz_steps[0]["answer"]
        assert lesson["label"] == "Local mini-lesson (rule-based)"
        assert "no LLM" in lesson["note"]
        assert lesson["audio_ready"] is False
        assert "not configured" in lesson["audio_note"].lower()

        stored = client.get(f"/api/language/decks/{deck['id']}").json()
        assert stored["lessons"][0]["id"] == lesson["id"]
        assert client.get(
            f"/api/language/decks/{deck['id']}/lessons/{lesson['id']}/audio"
        ).status_code == 404


def test_lookbook_tryon_is_honest_worker_gate(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post(
            "/api/lookbook/projects", json={"title": "Autumn Notes", "style": "cinematic"}
        ).json()
        look = client.post(
            f"/api/lookbook/projects/{project['id']}/looks",
            json={"title": "Coat and scarf", "pieces": "wool coat"},
        ).json()
        path = f"/api/lookbook/projects/{project['id']}/looks/{look['id']}/tryon"
        assert (
            client.post(
                "/api/lookbook/projects/lb-missing/looks/lbl-missing/tryon",
                files={"garment": ("shirt.png", _png_bytes(), "image/png")},
            ).status_code
            == 404
        )
        no_person = client.post(
            path, files={"garment": ("shirt.png", _png_bytes((10, 120, 220)), "image/png")}
        )
        assert no_person.status_code == 422
        assert "person photo" in no_person.json()["detail"].lower()

        generated = client.post(
            f"/api/lookbook/projects/{project['id']}/looks/{look['id']}/image"
        )
        assert generated.status_code == 200, generated.text
        blocked = client.post(
            path, files={"garment": ("shirt.png", _png_bytes((10, 120, 220)), "image/png")}
        )
        assert blocked.status_code == 422
        detail = blocked.json()["detail"]
        assert "needs local try-on worker" in detail
        assert "no fake try-on" in detail

        with_person = client.post(
            path,
            files={
                "garment": ("shirt.png", _png_bytes((10, 120, 220)), "image/png"),
                "person": ("person.png", _png_bytes(), "image/png"),
            },
        )
        assert with_person.status_code == 422
        assert "needs local try-on worker" in with_person.json()["detail"]

        bad = client.post(
            path,
            files={
                "garment": ("shirt.png", b"not-an-image", "image/png"),
                "person": ("person.png", _png_bytes(), "image/png"),
            },
        )
        assert bad.status_code == 422
        assert "readable image" in bad.json()["detail"]
        stored = client.get(f"/api/lookbook/projects/{project['id']}").json()
        assert "tryon" not in stored["looks"][0]


def test_campaign_sound_attach_and_clear(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        clip = _sound_clip(client)
        project = client.post(
            "/api/campaign/projects",
            json={"title": "Spring launch", "product": "Lantern Notes", "channels": ["social"]},
        ).json()
        assert (
            client.post(
                "/api/campaign/projects/cmp-missing/sound", json={"sound_id": clip["id"]}
            ).status_code
            == 404
        )
        assert (
            client.post(
                f"/api/campaign/projects/{project['id']}/sound",
                json={"sound_id": "snd-missing"},
            ).status_code
            == 422
        )
        attached = client.post(
            f"/api/campaign/projects/{project['id']}/sound",
            json={"sound_id": clip["id"]},
        )
        assert attached.status_code == 200, attached.text
        body = attached.json()
        assert body["sound_id"] == clip["id"]
        assert body["sound_title"] == "Rain bed"
        assert body["sound_audio_url"] == clip["audio_url"]
        assert body["sound"]["id"] == clip["id"]
        assert body["sound"]["audio_url"] == clip["audio_url"]
        stored = client.get(f"/api/campaign/projects/{project['id']}").json()
        assert stored["sound_audio_url"] == clip["audio_url"]

        cleared = client.delete(f"/api/campaign/projects/{project['id']}/sound")
        assert cleared.status_code == 200, cleared.text
        assert cleared.json()["sound"] is None
        assert cleared.json()["sound_id"] == ""
        assert cleared.json()["sound_audio_url"] == ""

        reattached = client.post(
            f"/api/campaign/projects/{project['id']}/sound",
            json={"sound_id": clip["id"]},
        )
        assert reattached.json()["sound_id"] == clip["id"]
        emptied = client.post(
            f"/api/campaign/projects/{project['id']}/sound", json={"sound_id": ""}
        )
        assert emptied.json()["sound"] is None
        assert emptied.json()["sound_audio_url"] == ""


def test_venue_ambience_project_and_spot(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        clip = _sound_clip(client)
        project = client.post(
            "/api/venue/projects", json={"title": "Lantern Hall", "place": "Gallery"}
        ).json()
        spot = client.post(
            f"/api/venue/projects/{project['id']}/spots",
            json={"title": "East doorway", "prompt": "A quiet doorway"},
        ).json()
        assert (
            client.post(
                "/api/venue/projects/ven-missing/ambience", json={"sound_id": clip["id"]}
            ).status_code
            == 404
        )
        assert (
            client.post(
                f"/api/venue/projects/{project['id']}/ambience",
                json={"sound_id": clip["id"], "spot_id": "spot-missing"},
            ).status_code
            == 404
        )
        assert (
            client.post(
                f"/api/venue/projects/{project['id']}/ambience",
                json={"sound_id": "snd-missing"},
            ).status_code
            == 422
        )
        attached = client.post(
            f"/api/venue/projects/{project['id']}/ambience",
            json={"sound_id": clip["id"]},
        )
        assert attached.status_code == 200, attached.text
        body = attached.json()
        assert body["ambience_sound_id"] == clip["id"]
        assert body["ambience_audio_url"] == clip["audio_url"]
        assert body["ambience"]["title"] == "Rain bed"

        spot_attached = client.post(
            f"/api/venue/projects/{project['id']}/ambience",
            json={"sound_id": clip["id"], "spot_id": spot["id"]},
        )
        assert spot_attached.status_code == 200, spot_attached.text
        spot_body = spot_attached.json()["spots"][0]
        assert spot_body["ambience_sound_id"] == clip["id"]
        assert spot_body["ambience_audio_url"] == clip["audio_url"]
        assert spot_body["ambience"]["id"] == clip["id"]

        spot_cleared = client.delete(
            f"/api/venue/projects/{project['id']}/ambience",
            params={"spot_id": spot["id"]},
        )
        assert spot_cleared.status_code == 200, spot_cleared.text
        assert spot_cleared.json()["spots"][0]["ambience"] is None
        assert spot_cleared.json()["ambience_sound_id"] == clip["id"]

        cleared = client.delete(f"/api/venue/projects/{project['id']}/ambience")
        assert cleared.status_code == 200, cleared.text
        assert cleared.json()["ambience"] is None
        assert cleared.json()["ambience_audio_url"] == ""


def test_choreo_mirror_motion_report(tmp_path: Path, monkeypatch) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        project = client.post(
            "/api/choreo/projects", json={"title": "Lantern Shuffle", "bpm": 100}
        ).json()
        assert (
            client.post(
                "/api/choreo/projects/cho-missing/mirror",
                files={"file": ("clip.mp4", b"fake-video", "video/mp4")},
            ).status_code
            == 404
        )
        first = Image.new("RGB", (80, 60), (20, 20, 20))
        second = Image.new("RGB", (80, 60), (20, 20, 20))
        for x in range(20, 60):
            for y in range(10, 30):
                second.putpixel((x, y), (230, 230, 230))
        monkeypatch.setattr(look_service, "_ffmpeg", lambda _settings: "ffmpeg")
        monkeypatch.setattr(
            look_service, "_extract_video_frames", lambda *_args: [first, second, first]
        )
        checked = client.post(
            f"/api/choreo/projects/{project['id']}/mirror",
            files={"file": ("walk.mp4", b"fake-video-bytes", "video/mp4")},
        )
        assert checked.status_code == 200, checked.text
        body = checked.json()
        mirror = body["mirror"]
        assert mirror["kind"] == "video"
        assert mirror["frames_sampled"] == 3
        assert mirror["motion_score"] > 0
        assert mirror["motion_regions"]
        assert "MediaPipe" in mirror["note"]
        stored = client.get(f"/api/choreo/projects/{project['id']}").json()
        assert stored["mirror"]["frames_sampled"] == 3

        monkeypatch.setattr(look_service, "_ffmpeg", lambda _settings: "")
        no_ffmpeg = client.post(
            f"/api/choreo/projects/{project['id']}/mirror",
            files={"file": ("walk.mp4", b"fake-video-bytes", "video/mp4")},
        )
        assert no_ffmpeg.status_code == 422
        assert "ffmpeg" in no_ffmpeg.json()["detail"]


def test_puppet_animate_honest_gate(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post("/api/puppet/projects", json={"title": "The Lost Lantern"}).json()
        assert client.post("/api/puppet/projects/ppt-missing/animate").status_code == 404
        blocked = client.post(f"/api/puppet/projects/{project['id']}/animate")
        assert blocked.status_code == 422
        detail = blocked.json()["detail"]
        assert "Puppet performance video needs local gesture/animation worker" in detail
        assert "no fake" in detail.lower()
        stored = client.get(f"/api/puppet/projects/{project['id']}").json()
        assert "video_url" not in stored


def test_shorts_creates_dub_job_from_captions(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post(
            "/api/shorts/projects",
            files={"media": ("talk.mp4", b"fake-mp4", "video/mp4")},
            data={"title": "Long talk"},
        ).json()
        assert (
            client.post(
                "/api/shorts/projects/sh-missing/dub", json={"target_language": "es"}
            ).status_code
            == 404
        )
        empty = client.post(
            f"/api/shorts/projects/{project['id']}/dub", json={"target_language": "es"}
        )
        assert empty.status_code == 422
        assert "caption" in empty.json()["detail"].lower()

        client.post(
            f"/api/shorts/projects/{project['id']}/clips",
            json={
                "title": "Opening",
                "start_seconds": 0,
                "end_seconds": 5,
                "caption": "Mara: We agreed to launch on Friday.",
            },
        )
        client.post(
            f"/api/shorts/projects/{project['id']}/clips",
            json={
                "title": "Reply",
                "start_seconds": 5,
                "end_seconds": 9,
                "caption": "Tom: I will send the invite list.",
            },
        )
        same_language = client.post(
            f"/api/shorts/projects/{project['id']}/dub", json={"target_language": "en"}
        )
        assert same_language.status_code == 422
        created = client.post(
            f"/api/shorts/projects/{project['id']}/dub", json={"target_language": "es"}
        )
        assert created.status_code == 201, created.text
        job = created.json()
        assert job["source_language"] == "en"
        assert job["target_language"] == "es"
        assert "We agreed to launch on Friday." in job["original_script"]
        assert "I will send the invite list." in job["original_script"]
        assert "Long talk" in job["title"]
        assert job["translation_mode"] == "demo"
        jobs = client.get("/api/dub/jobs").json()["jobs"]
        assert any(item["id"] == job["id"] for item in jobs)


def test_access_sign_language_info_is_honest(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        response = client.get("/api/access/sign/info")
        assert response.status_code == 200
        body = response.json()
        assert body["available"] is False
        assert body["needs_local_sign_model"] is True
        assert "local sign-language avatar model not installed" in body["note"]
        assert body["label"] == "Sign language avatar"


def test_live_show_sound_attach_and_clear(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        clip = _sound_clip(client)
        project = client.post(
            "/api/live-show/projects", json={"title": "Friday Workshop", "host": "Mara"}
        ).json()
        assert (
            client.post(
                "/api/live-show/projects/lvs-missing/sound", json={"sound_id": clip["id"]}
            ).status_code
            == 404
        )
        assert (
            client.post(
                f"/api/live-show/projects/{project['id']}/sound",
                json={"sound_id": "snd-missing"},
            ).status_code
            == 422
        )
        attached = client.post(
            f"/api/live-show/projects/{project['id']}/sound",
            json={"sound_id": clip["id"]},
        )
        assert attached.status_code == 200, attached.text
        body = attached.json()
        assert body["sound_id"] == clip["id"]
        assert body["sound_title"] == "Rain bed"
        assert body["sound_audio_url"] == clip["audio_url"]
        assert body["sound"]["note"] == clip["note"]
        stored = client.get(f"/api/live-show/projects/{project['id']}").json()
        assert stored["sound_id"] == clip["id"]

        cleared = client.delete(f"/api/live-show/projects/{project['id']}/sound")
        assert cleared.status_code == 200, cleared.text
        assert cleared.json()["sound"] is None
        assert cleared.json()["sound_audio_url"] == ""


def test_storybook_ambience_attach_and_clear(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        clip = _sound_clip(client)
        story = client.post(
            "/api/storybook/stories",
            json={"theme": "bedtime", "child_name": "Mia", "lesson": "small steps count"},
        ).json()
        assert (
            client.post(
                "/api/storybook/stories/story-missing/ambience", json={"sound_id": clip["id"]}
            ).status_code
            == 404
        )
        assert (
            client.post(
                f"/api/storybook/stories/{story['id']}/ambience",
                json={"sound_id": "snd-missing"},
            ).status_code
            == 422
        )
        attached = client.post(
            f"/api/storybook/stories/{story['id']}/ambience",
            json={"sound_id": clip["id"]},
        )
        assert attached.status_code == 200, attached.text
        body = attached.json()
        assert body["ambience_sound_id"] == clip["id"]
        assert body["ambience_title"] == "Rain bed"
        assert body["ambience_audio_url"] == clip["audio_url"]
        assert body["ambience"]["audio_url"] == clip["audio_url"]
        stored = client.get(f"/api/storybook/stories/{story['id']}").json()
        assert stored["ambience_sound_id"] == clip["id"]

        cleared = client.delete(f"/api/storybook/stories/{story['id']}/ambience")
        assert cleared.status_code == 200, cleared.text
        assert cleared.json()["ambience"] is None
        assert cleared.json()["ambience_audio_url"] == ""
        emptied = client.post(
            f"/api/storybook/stories/{story['id']}/ambience", json={"sound_id": ""}
        )
        assert emptied.json()["ambience"] is None


def test_audio_description_scribe_from_cues(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        project = client.post(
            "/api/audio-description/projects",
            files={"video": ("film.mp4", b"fake-mp4", "video/mp4")},
            data={"title": "Garden film"},
        ).json()
        assert client.post("/api/audio-description/projects/ad-missing/scribe").status_code == 404
        empty = client.post(f"/api/audio-description/projects/{project['id']}/scribe")
        assert empty.status_code == 422
        assert "cue" in empty.json()["detail"].lower()

        client.post(
            f"/api/audio-description/projects/{project['id']}/cues",
            json={
                "start_seconds": 1,
                "end_seconds": 4,
                "text": "Mara: Morning light over the garden.",
            },
        )
        client.post(
            f"/api/audio-description/projects/{project['id']}/cues",
            json={
                "start_seconds": 5,
                "end_seconds": 8,
                "text": "Tom: A cat crosses the path.",
            },
        )
        scribed = client.post(f"/api/audio-description/projects/{project['id']}/scribe")
        assert scribed.status_code == 200, scribed.text
        body = scribed.json()
        assert body["scribe"]["speakers"] == ["Mara", "Tom"]
        assert body["scribe"]["speaker_count"] == 2
        assert len(body["scribe"]["chapters"]) >= 1
        assert body["scribe"]["label"] == "Local speaker labels"
        stored = client.get(f"/api/audio-description/projects/{project['id']}").json()
        assert stored["scribe"]["speakers"] == ["Mara", "Tom"]
