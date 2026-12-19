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


def test_music_video_presets_and_project_crud(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        presets = client.get("/api/music-video/presets")
        assert presets.status_code == 200
        body = presets.json()
        assert body["local_only"] is True
        assert body["label"] == "AI-generated"
        assert [item["id"] for item in body["styles"]] == [
            "cinematic",
            "neon",
            "poster",
            "portrait",
            "watercolor",
        ]
        assert [item["id"] for item in body["motions"]] == ["still", "pan", "zoom"]

        created = client.post(
            "/api/music-video/projects",
            json={
                "title": "Midnight City",
                "lyrics": "[Verse]\nNeon rain on the avenue\n[Chorus]\nWe run into the night",
                "style": "neon",
            },
        )
        assert created.status_code == 201
        project = created.json()
        assert project["id"].startswith("mv-")
        assert project["title"] == "Midnight City"
        assert project["style"] == "neon"
        assert project["status"] == "draft"
        assert project["label"] == "AI-generated"
        assert "local" in project["note"].lower()
        scenes = project["scenes"]
        assert len(scenes) == 2
        assert scenes[0]["section"] == "Verse"
        assert scenes[0]["lyrics_excerpt"] == "Neon rain on the avenue"
        assert scenes[0]["order"] == 1
        assert scenes[1]["section"] == "Chorus"
        assert scenes[1]["order"] == 2

        listed = client.get("/api/music-video/projects")
        assert listed.status_code == 200
        assert [item["id"] for item in listed.json()["projects"]] == [project["id"]]

        fetched = client.get(f"/api/music-video/projects/{project['id']}")
        assert fetched.status_code == 200
        assert fetched.json()["scenes"][0]["id"] == scenes[0]["id"]

        updated = client.put(
            f"/api/music-video/projects/{project['id']}",
            json={"title": "Midnight City (cut)", "style": "cinematic"},
        )
        assert updated.status_code == 200
        assert updated.json()["title"] == "Midnight City (cut)"
        assert updated.json()["style"] == "cinematic"

        bad_style = client.put(
            f"/api/music-video/projects/{project['id']}", json={"style": "vaporwave"}
        )
        assert bad_style.status_code == 422
        missing_song = client.post(
            "/api/music-video/projects", json={"title": "No song", "song_id": "sing-missing"}
        )
        assert missing_song.status_code == 422
        empty_title = client.post("/api/music-video/projects", json={"title": "   "})
        assert empty_title.status_code == 422

        deleted = client.delete(f"/api/music-video/projects/{project['id']}")
        assert deleted.status_code == 204
        assert client.get(f"/api/music-video/projects/{project['id']}").status_code == 404


def test_music_video_defaults_and_song_snapshot(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        song = client.post(
            "/api/sing/songs",
            json={
                "title": "Paper Lanterns",
                "style": "folk",
                "lyrics": "Paper lanterns in the sky\nWatch them slowly drift on by",
            },
        )
        assert song.status_code == 201
        song_body = song.json()
        project = client.post(
            "/api/music-video/projects",
            json={"title": "Paper Lanterns Live", "song_id": song_body["id"]},
        )
        assert project.status_code == 201
        body = project.json()
        assert body["song_id"] == song_body["id"]
        assert body["song_title"] == "Paper Lanterns"
        assert body["song_audio_url"] == song_body["audio_url"]
        assert len(body["scenes"]) == 4
        assert [scene["section"] for scene in body["scenes"]] == [
            "Verse 1",
            "Chorus",
            "Verse 2",
            "Finale",
        ]
        assert all(scene["image_id"] == "" for scene in body["scenes"])
        assert all(scene["prompt"] for scene in body["scenes"])


def test_music_video_scene_board_images_and_bundle(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/music-video/projects",
            json={"title": "Lanterns", "lyrics": "One line\nTwo line", "style": "poster"},
        )
        project = created.json()
        project_id = project["id"]
        first_scene = project["scenes"][0]

        updated = client.put(
            f"/api/music-video/projects/{project_id}/scenes/{first_scene['id']}",
            json={
                "prompt": "A paper lantern floating over a river",
                "style": "watercolor",
                "motion": "zoom",
                "duration": 6,
            },
        )
        assert updated.status_code == 200
        scene = updated.json()
        assert scene["prompt"] == "A paper lantern floating over a river"
        assert scene["style"] == "watercolor"
        assert scene["motion"] == "zoom"
        assert scene["duration"] == 6

        bad_motion = client.put(
            f"/api/music-video/projects/{project_id}/scenes/{first_scene['id']}",
            json={"motion": "teleport"},
        )
        assert bad_motion.status_code == 422
        bad_duration = client.put(
            f"/api/music-video/projects/{project_id}/scenes/{first_scene['id']}",
            json={"duration": 99},
        )
        assert bad_duration.status_code == 422
        empty_prompt = client.put(
            f"/api/music-video/projects/{project_id}/scenes/{first_scene['id']}",
            json={"prompt": "  "},
        )
        assert empty_prompt.status_code == 422

        generated = client.post(
            f"/api/music-video/projects/{project_id}/scenes/{first_scene['id']}/image"
        )
        assert generated.status_code == 200
        scene = generated.json()
        assert scene["image_id"].startswith("img-")
        assert scene["image_generator"] == "local-demo"
        assert scene["image_url"] == f"/api/imagine/images/{scene['image_id']}"
        image = client.get(scene["image_url"])
        assert image.status_code == 200
        assert image.headers["content-type"] == "image/png"

        added = client.post(
            f"/api/music-video/projects/{project_id}/scenes",
            json={"section": "Bridge", "prompt": "Bridge scene", "duration": 5},
        )
        assert added.status_code == 201
        added_scene = added.json()
        assert added_scene["order"] == 3
        assert added_scene["duration"] == 5

        after = client.get(f"/api/music-video/projects/{project_id}").json()
        assert after["scenes"][0]["image_id"] == scene["image_id"]
        assert [item["order"] for item in after["scenes"]] == [1, 2, 3]

        bundle = client.get(f"/api/music-video/projects/{project_id}/bundle")
        assert bundle.status_code == 200
        assert "attachment" in bundle.headers["content-disposition"]
        payload = bundle.json()
        assert payload["format"] == "avatar-music-video-bundle-v1"
        assert payload["project"]["id"] == project_id
        assert "not applied" in payload["note"]

        deleted_scene = client.delete(
            f"/api/music-video/projects/{project_id}/scenes/{first_scene['id']}"
        )
        assert deleted_scene.status_code == 204
        after_delete = client.get(f"/api/music-video/projects/{project_id}").json()
        assert [item["order"] for item in after_delete["scenes"]] == [1, 2]

        assert (
            client.delete(f"/api/music-video/projects/{project_id}/scenes/mvs-missing").status_code
            == 404
        )
        assert client.get("/api/music-video/projects/mv-missing").status_code == 404


def test_music_video_render_gif_fallback_and_cleanup(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr("avatar.services.music_video._ffmpeg_binary", lambda settings: "")
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/music-video/projects",
            json={"title": "Quiet Lights", "lyrics": "First light\nSecond light", "style": "neon"},
        )
        project = created.json()
        project_id = project["id"]
        first_scene = project["scenes"][0]
        client.put(
            f"/api/music-video/projects/{project_id}/scenes/{first_scene['id']}",
            json={"motion": "zoom", "duration": 2},
        )
        generated = client.post(
            f"/api/music-video/projects/{project_id}/scenes/{first_scene['id']}/image"
        )
        assert generated.status_code == 200
        assert generated.json()["image_id"]

        rendered = client.post(f"/api/music-video/projects/{project_id}/render")
        assert rendered.status_code == 201
        record = rendered.json()
        assert record["id"].startswith("mvr-")
        assert record["format"] == "gif"
        assert record["media_type"] == "image/gif"
        assert record["audio_included"] is False
        assert record["used_placeholder"] is True
        assert record["label"] == "AI-generated"
        assert "ffmpeg" in record["note"].lower()
        assert "placeholder" in record["note"].lower()
        assert record["duration_seconds"] == 6

        download = client.get(record["download_url"])
        assert download.status_code == 200
        assert download.headers["content-type"] == "image/gif"
        assert download.content[:6] in {b"GIF87a", b"GIF89a"}

        listed = client.get(f"/api/music-video/projects/{project_id}/renders")
        assert listed.status_code == 200
        assert [item["id"] for item in listed.json()["renders"]] == [record["id"]]

        assert client.delete(f"/api/music-video/renders/{record['id']}").status_code == 204
        assert client.get(record["download_url"]).status_code == 404
        assert client.post(f"/api/music-video/projects/{project_id}/render").status_code == 201
        assert client.delete(f"/api/music-video/projects/{project_id}").status_code == 204
        renders_url = f"/api/music-video/projects/{project_id}/renders"
        assert client.get(renders_url).status_code == 404
        assert client.delete(f"/api/music-video/renders/{record['id']}").status_code == 404


def test_music_video_render_mp4_with_song_audio(tmp_path: Path, monkeypatch) -> None:
    def fake_mp4(settings, frames, audio_path, target):
        assert frames
        assert audio_path is not None and audio_path.is_file()
        target.write_bytes(b"fake-mp4-bytes")
        return True

    monkeypatch.setattr("avatar.services.music_video._ffmpeg_binary", lambda settings: "ffmpeg")
    monkeypatch.setattr("avatar.services.music_video._encode_mp4", fake_mp4)
    with TestClient(create_app(_settings(tmp_path))) as client:
        song = client.post(
            "/api/sing/songs",
            json={
                "title": "Stage Lights",
                "style": "pop",
                "lyrics": "Stage lights up\nSing it out",
            },
        )
        assert song.status_code == 201
        created = client.post(
            "/api/music-video/projects",
            json={"title": "Stage Lights Video", "song_id": song.json()["id"]},
        )
        project_id = created.json()["id"]
        rendered = client.post(f"/api/music-video/projects/{project_id}/render")
        assert rendered.status_code == 201
        record = rendered.json()
        assert record["format"] == "mp4"
        assert record["media_type"] == "video/mp4"
        assert record["audio_included"] is True
        assert record["song_audio_url"] == song.json()["audio_url"]
        assert "lip-sync" in record["note"].lower()
        download = client.get(record["download_url"])
        assert download.status_code == 200
        assert download.headers["content-type"] == "video/mp4"
        assert download.content == b"fake-mp4-bytes"

        empty = client.post(
            "/api/music-video/projects",
            json={"title": "Empty project"},
        ).json()
        for scene in empty["scenes"]:
            client.delete(f"/api/music-video/projects/{empty['id']}/scenes/{scene['id']}")
        assert client.post(f"/api/music-video/projects/{empty['id']}/render").status_code == 422
