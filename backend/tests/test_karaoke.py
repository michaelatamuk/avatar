from __future__ import annotations

import array
import io
import wave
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


def _stereo_wav(frames: int = 3200, rate: int = 16000) -> bytes:
    samples = array.array("h")
    for index in range(frames):
        tone = int(8000 * __import__("math").sin(index / 8))
        samples.extend((tone + 500, tone - 500 + 300))
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as writer:
        writer.setnchannels(2)
        writer.setsampwidth(2)
        writer.setframerate(rate)
        writer.writeframes(samples.tobytes())
    return buffer.getvalue()


def test_karaoke_project_lrc_lyrics_instrumental_and_exports(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/karaoke/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["conversion_available"] is False
        assert body["worker"]["worker_voice_convert_available"] is False
        assert "voice-conversion worker" in body["note"]

        created = client.post(
            "/api/karaoke/projects",
            data={
                "title": "Lantern Song",
                "lyrics": "[00:12.50]Second line\n[00:05.00]First line\nplain outro",
                "consent_confirmed": "true",
            },
            files={"audio": ("lantern.wav", _stereo_wav(), "audio/wav")},
        )
        assert created.status_code == 201
        project = created.json()
        project_id = project["id"]
        assert project["id"].startswith("kar-")
        assert project["title"] == "Lantern Song"
        assert project["source_type"] == "upload"
        assert project["synced"] is True
        assert project["consent_confirmed"] is True
        assert project["label"] == "Karaoke - local"
        assert "voice-conversion worker" in project["note"]
        assert "Generate AI cover vocal" in project["conversion_note"]
        assert project["cover_ready"] is False
        assert project["cover_label"] == "AI cover"
        lines = project["lines"]
        assert [line["text"] for line in lines] == ["First line", "Second line", "plain outro"]
        assert lines[0]["start_seconds"] == 5.0
        assert lines[1]["start_seconds"] == 12.5
        assert lines[2]["start_seconds"] == 16.5
        assert project["instrumental_ready"] is True
        assert project["instrumental_url"].endswith("/instrumental")
        assert "Clean" in project["instrumental_note"]

        audio = client.get(project["audio_url"])
        assert audio.status_code == 200
        assert audio.headers["content-type"] == "audio/wav"
        assert audio.content == _stereo_wav()
        instrumental = client.get(project["instrumental_url"])
        assert instrumental.status_code == 200
        assert instrumental.headers["content-type"] == "audio/wav"
        assert instrumental.content[:4] == b"RIFF"
        assert client.get("/api/clean/clips").json()["clips"] == []

        lrc = client.get(project["lrc_url"])
        assert lrc.status_code == 200
        assert "attachment" in lrc.headers["content-disposition"]
        assert "[ti:Lantern Song]" in lrc.text
        assert "[00:05.00]First line" in lrc.text
        assert "[00:12.50]Second line" in lrc.text
        srt = client.get(project["srt_url"])
        assert srt.status_code == 200
        assert "00:00:05,000 --> 00:00:12,500" in srt.text
        assert "First line" in srt.text
        pdf = client.get(f"/api/karaoke/projects/{project_id}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000
        json_export = client.get(f"/api/karaoke/projects/{project_id}/export?format=json")
        assert json_export.status_code == 200
        assert json_export.headers["content-type"].startswith("application/json")
        assert "attachment" in json_export.headers["content-disposition"]
        json_body = json_export.json()
        assert json_body["id"] == project_id
        assert len(json_body["lines"]) == 3
        assert client.get(f"/api/karaoke/projects/{project_id}/export?format=docx").status_code == 422

        updated = client.put(
            f"/api/karaoke/projects/{project_id}",
            json={
                "title": "Lantern Song (live)",
                "lyrics": "Line one\nLine two",
                "consent_confirmed": False,
            },
        )
        assert updated.status_code == 200
        assert updated.json()["title"] == "Lantern Song (live)"
        assert updated.json()["synced"] is False
        assert [line["start_seconds"] for line in updated.json()["lines"]] == [0.0, 4.0]
        assert updated.json()["consent_confirmed"] is False

        listed = client.get("/api/karaoke/projects")
        assert listed.status_code == 200
        assert [item["id"] for item in listed.json()["projects"]] == [project_id]
        assert client.get(f"/api/karaoke/projects/{project_id}").status_code == 200

        assert client.delete(f"/api/karaoke/projects/{project_id}").status_code == 204
        assert client.get(project["audio_url"]).status_code == 404
        assert client.get(project["instrumental_url"]).status_code == 404
        assert client.get(f"/api/karaoke/projects/{project_id}").status_code == 404


def test_karaoke_from_sing_song_and_validation(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        song = client.post(
            "/api/sing/songs",
            json={
                "title": "Paper Lanterns",
                "style": "folk",
                "lyrics": "Paper lanterns in the sky",
            },
        )
        assert song.status_code == 201
        created = client.post(
            "/api/karaoke/projects",
            data={
                "title": "Paper Lanterns Karaoke",
                "song_id": song.json()["id"],
                "lyrics": "Hello",
            },
        )
        assert created.status_code == 201
        project = created.json()
        assert project["source_type"] == "sing"
        assert project["song_id"] == song.json()["id"]
        assert client.get(project["audio_url"]).status_code == 200
        assert client.get("/api/karaoke/projects/kar-missing").status_code == 404
        assert client.get("/api/karaoke/projects/kar-missing/export").status_code == 404

        no_audio = client.post("/api/karaoke/projects", data={"title": "Empty"})
        assert no_audio.status_code == 422
        missing_song = client.post("/api/karaoke/projects", data={"title": "Missing", "song_id": "sing-missing"})
        assert missing_song.status_code == 422
        bad_type = client.post(
            "/api/karaoke/projects",
            data={"title": "Bad"},
            files={"audio": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_type.status_code == 415
        empty = client.post(
            "/api/karaoke/projects",
            data={"title": "Empty file"},
            files={"audio": ("empty.wav", b"", "audio/wav")},
        )
        assert empty.status_code == 400


def test_karaoke_accepts_srt_lyrics_timestamps(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        srt = "1\n00:00:07,500 --> 00:00:10,000\nFirst SRT line\n\n2\n00:00:03,250 --> 00:00:06,000\nSecond SRT line\non two rows\n"
        created = client.post(
            "/api/karaoke/projects",
            data={"title": "SRT Song", "lyrics": srt, "consent_confirmed": "true"},
            files={"audio": ("srtsong.wav", _stereo_wav(), "audio/wav")},
        )
        assert created.status_code == 201
        project = created.json()
        assert project["synced"] is True
        assert [line["text"] for line in project["lines"]] == [
            "Second SRT line on two rows",
            "First SRT line",
        ]
        assert [line["start_seconds"] for line in project["lines"]] == [3.25, 7.5]
        assert project["lines"][0]["id"] == "kln-001"
        lrc = client.get(project["lrc_url"]).text
        assert "[00:03.25]Second SRT line on two rows" in lrc
        assert "[00:07.50]First SRT line" in lrc
        assert client.delete(f"/api/karaoke/projects/{project['id']}").status_code == 204


def test_karaoke_cover_requires_consent_and_local_worker(tmp_path: Path, monkeypatch) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        created = client.post(
            "/api/karaoke/projects",
            data={"title": "Cover Test", "lyrics": "Line one", "consent_confirmed": "false"},
            files={"audio": ("lantern.wav", _stereo_wav(), "audio/wav")},
        )
        project = created.json()
        project_id = project["id"]
        no_consent = client.post(f"/api/karaoke/projects/{project_id}/cover")
        assert no_consent.status_code == 422
        assert "consent" in no_consent.json()["detail"].lower()
        client.put(f"/api/karaoke/projects/{project_id}", json={"consent_confirmed": True})
        offline = client.post(f"/api/karaoke/projects/{project_id}/cover")
        assert offline.status_code == 422
        assert "voice-conversion worker" in offline.json()["detail"]
        assert client.get(f"/api/karaoke/projects/{project_id}/cover").status_code == 404

        cover_wav = _stereo_wav(frames=1600)

        def fake_status(settings):
            return {
                "worker_configured": True,
                "worker_local": True,
                "worker_url": "http://127.0.0.1:8793",
                "worker_model": "seed-vc-test",
                "worker_error": None,
                "worker_voice_convert_available": True,
            }

        def fake_call(settings, audio_bytes, filename, media_type, voice_id):
            assert audio_bytes[:4] == b"RIFF"
            assert voice_id == "default"
            return cover_wav

        monkeypatch.setattr("avatar.services.karaoke.worker_status", fake_status)
        monkeypatch.setattr("avatar.services.karaoke._call_worker_cover", fake_call)
        generated = client.post(f"/api/karaoke/projects/{project_id}/cover")
        assert generated.status_code == 201
        body = generated.json()
        assert body["cover_ready"] is True
        assert body["cover_url"] == f"/api/karaoke/projects/{project_id}/cover"
        assert body["cover_label"] == "AI cover"
        assert body["cover_model"] == "seed-vc-test"
        assert "AI cover vocal generated locally" in body["cover_note"]
        audio = client.get(body["cover_url"])
        assert audio.status_code == 200
        assert audio.headers["content-type"] == "audio/wav"
        assert audio.content == cover_wav

        withdrawn = client.put(f"/api/karaoke/projects/{project_id}", json={"consent_confirmed": False})
        assert withdrawn.status_code == 200
        assert withdrawn.json()["cover_ready"] is False
        assert client.get(body["cover_url"]).status_code == 404
        assert client.post(f"/api/karaoke/projects/{project_id}/cover").status_code == 422
        assert client.post("/api/karaoke/projects/kar-missing/cover").status_code == 404
