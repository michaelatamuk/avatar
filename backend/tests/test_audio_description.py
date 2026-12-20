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


def _tone_wav(seconds: float = 0.5, rate: int = 16000) -> bytes:
    samples = array.array("h", (2000 for _ in range(int(seconds * rate))))
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as writer:
        writer.setnchannels(1)
        writer.setsampwidth(2)
        writer.setframerate(rate)
        writer.writeframes(samples.tobytes())
    return buffer.getvalue()


class FakeVoice:
    configured = True

    def __init__(self) -> None:
        self.calls: list[tuple[str, str, str]] = []

    def synthesize(
        self, text: str, language: str = "en", voice_id: str = "default"
    ) -> bytes:
        self.calls.append((text, language, voice_id))
        return _tone_wav(0.5)


def test_audio_description_project_cues_srt_and_narration(tmp_path: Path) -> None:
    from avatar.api import get_voice

    fake_voice = FakeVoice()
    app = create_app(_settings(tmp_path))
    app.dependency_overrides[get_voice] = lambda: fake_voice
    with TestClient(app) as client:
        info = client.get("/api/audio-description/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert "mux" in body["note"].lower()

        created = client.post(
            "/api/audio-description/projects",
            data={"title": "Garden film", "duration_seconds": "12"},
            files={"video": ("garden.mp4", b"fake-mp4-bytes", "video/mp4")},
        )
        assert created.status_code == 201
        project = created.json()
        project_id = project["id"]
        assert project["id"].startswith("ad-")
        assert project["title"] == "Garden film"
        assert project["duration_seconds"] == 12
        assert project["cues"] == []
        assert project["narration_ready"] is False
        assert project["label"] == "Synthetic narration"
        assert "not muxed" in project["note"]

        video = client.get(project["video_url"])
        assert video.status_code == 200
        assert video.headers["content-type"] == "video/mp4"
        assert video.content == b"fake-mp4-bytes"
        assert client.get(project["video_url"].replace("/video", "/narration")).status_code == 404

        bad_type = client.post(
            "/api/audio-description/projects",
            files={"video": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_type.status_code == 415
        empty = client.post(
            "/api/audio-description/projects",
            files={"video": ("empty.mp4", b"", "video/mp4")},
        )
        assert empty.status_code == 400
        no_cues = client.post(
            f"/api/audio-description/projects/{project_id}/narration", json={}
        )
        assert no_cues.status_code == 422

        second = client.post(
            f"/api/audio-description/projects/{project_id}/cues",
            json={"start_seconds": 5, "end_seconds": 8, "text": "Mara opens the gate."},
        )
        assert second.status_code == 201
        first = client.post(
            f"/api/audio-description/projects/{project_id}/cues",
            json={"start_seconds": 1, "end_seconds": 3.5, "text": "Morning light over the garden."},
        )
        assert first.status_code == 201
        assert first.json()["order"] == 1
        after_cues = client.get(f"/api/audio-description/projects/{project_id}").json()
        assert [cue["text"] for cue in after_cues["cues"]] == [
            "Morning light over the garden.",
            "Mara opens the gate.",
        ]

        bad_times = client.post(
            f"/api/audio-description/projects/{project_id}/cues",
            json={"start_seconds": 5, "end_seconds": 4, "text": "Bad"},
        )
        assert bad_times.status_code == 422
        empty_text = client.post(
            f"/api/audio-description/projects/{project_id}/cues",
            json={"start_seconds": 1, "end_seconds": 2, "text": "   "},
        )
        assert empty_text.status_code == 422

        first_cue_id = first.json()["id"]
        updated = client.put(
            f"/api/audio-description/projects/{project_id}/cues/{first_cue_id}",
            json={"end_seconds": 4, "text": "Morning light over the quiet garden."},
        )
        assert updated.status_code == 200
        assert updated.json()["end_seconds"] == 4
        assert updated.json()["text"] == "Morning light over the quiet garden."
        assert (
            client.put(
                f"/api/audio-description/projects/{project_id}/cues/{first_cue_id}",
                json={"text": " "},
            ).status_code
            == 422
        )

        renamed = client.put(
            f"/api/audio-description/projects/{project_id}",
            json={"title": "Garden film evening cut"},
        )
        assert renamed.status_code == 200
        assert renamed.json()["title"] == "Garden film evening cut"
        assert len(renamed.json()["cues"]) >= 1
        assert (
            client.put(
                f"/api/audio-description/projects/{project_id}", json={"title": "   "}
            ).status_code
            == 422
        )
        assert (
            client.put(
                "/api/audio-description/projects/ad-missing", json={"title": "X"}
            ).status_code
            == 404
        )

        srt = client.get(project["srt_url"])
        assert srt.status_code == 200
        assert "attachment" in srt.headers["content-disposition"]
        text = srt.text
        assert "1\n00:00:01,000 --> 00:00:04,000" in text
        assert "Morning light over the quiet garden." in text
        assert "2\n00:00:05,000 --> 00:00:08,000" in text

        pdf = client.get(f"/api/audio-description/projects/{project_id}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000
        json_export = client.get(f"/api/audio-description/projects/{project_id}/export?format=json")
        assert json_export.status_code == 200
        assert json_export.headers["content-type"].startswith("application/json")
        assert "attachment" in json_export.headers["content-disposition"]
        json_body = json_export.json()
        assert json_body["id"] == project_id
        assert len(json_body["cues"]) == 2
        csv_export = client.get(f"/api/audio-description/projects/{project_id}/export?format=csv")
        assert csv_export.status_code == 200
        assert csv_export.headers["content-type"].startswith("text/csv")
        assert "attachment" in csv_export.headers["content-disposition"]
        csv_lines = csv_export.text.strip().splitlines()
        assert csv_lines[0] == "order,start_seconds,end_seconds,text"
        assert len(csv_lines) == 3
        assert csv_lines[1].startswith("1,1.00,4.00,")
        assert (
            client.get(
                f"/api/audio-description/projects/{project_id}/export?format=html"
            ).status_code
            == 422
        )
        assert (
            client.get("/api/audio-description/projects/ad-missing/export?format=pdf").status_code
            == 404
        )

        narrated = client.post(
            f"/api/audio-description/projects/{project_id}/narration",
            json={"language": "en", "voice_id": "default"},
        )
        assert narrated.status_code == 200
        body = narrated.json()
        assert body["narration_ready"] is True
        assert body["narration_bytes"] > 1000
        assert body["narration_duration_seconds"] >= 8
        assert body["narration_rendered_at"]
        assert "not muxed" in body["narration_note"]
        assert len(fake_voice.calls) == 2
        assert fake_voice.calls[0] == ("Morning light over the quiet garden.", "en", "default")

        narration_file = client.get(body["narration_url"])
        assert narration_file.status_code == 200
        assert narration_file.headers["content-type"] == "audio/wav"
        with wave.open(io.BytesIO(narration_file.content), "rb") as reader:
            assert reader.getnchannels() == 1
            assert reader.getframerate() == 16000
            assert reader.getnframes() / 16000 >= 8

        assert (
            client.delete(f"/api/audio-description/projects/{project_id}/cues/{first_cue_id}")
            .status_code
            == 204
        )
        remaining = client.get(f"/api/audio-description/projects/{project_id}").json()
        assert len(remaining["cues"]) == 1
        assert remaining["cues"][0]["order"] == 1
        assert (
            client.delete(
                f"/api/audio-description/projects/{project_id}/cues/adc-missing"
            ).status_code
            == 404
        )

        assert client.delete(f"/api/audio-description/projects/{project_id}").status_code == 204
        assert client.get(project["video_url"]).status_code == 404
        assert client.get(body["narration_url"]).status_code == 404
        assert client.get(f"/api/audio-description/projects/{project_id}").status_code == 404

    app.dependency_overrides.clear()


def test_audio_description_project_list_and_missing(tmp_path: Path) -> None:
    app = create_app(_settings(tmp_path))
    with TestClient(app) as client:
        created = client.post(
            "/api/audio-description/projects",
            data={"title": "Clip"},
            files={"video": ("clip.webm", b"fake-webm", "video/webm")},
        )
        assert created.status_code == 201
        project = created.json()
        assert project["video_url"].endswith("/video")
        listed = client.get("/api/audio-description/projects")
        assert listed.status_code == 200
        assert [item["id"] for item in listed.json()["projects"]] == [project["id"]]
        assert client.get("/api/audio-description/projects/ad-missing").status_code == 404
        assert client.get("/api/audio-description/projects/ad-missing/srt").status_code == 404
        assert (
            client.post(
                "/api/audio-description/projects/ad-missing/cues",
                json={"start_seconds": 1, "end_seconds": 2, "text": "x"},
            ).status_code
            == 404
        )
        assert (
            client.post("/api/audio-description/projects/ad-missing/narration", json={}).status_code
            == 404
        )


def test_audio_description_mux_uses_local_ffmpeg_with_fallback(tmp_path: Path, monkeypatch) -> None:
    from avatar.api import get_voice

    calls: list[list[str]] = []

    class Result:
        def __init__(self, code: int) -> None:
            self.returncode = code
            self.stderr = b""

    def fake_run(command, capture_output, timeout, check):
        calls.append(list(command))
        if len(calls) == 1:
            return Result(1)
        target = Path(command[-1])
        target.write_bytes(b"fake-described-mp4")
        return Result(0)

    app = create_app(_settings(tmp_path))
    app.dependency_overrides[get_voice] = lambda: FakeVoice()
    with TestClient(app) as client:
        monkeypatch.setattr("avatar.services.audio_description._ffmpeg_binary", lambda settings: "")
        info = client.get("/api/audio-description/info").json()
        assert info["ffmpeg_available"] is False
        assert "ffmpeg was not found" in info["note"]

        project = client.post(
            "/api/audio-description/projects",
            data={"title": "Mux test"},
            files={"video": ("clip.mp4", b"fake-mp4", "video/mp4")},
        ).json()
        project_id = project["id"]
        no_narration = client.post(f"/api/audio-description/projects/{project_id}/mux")
        assert no_narration.status_code == 422
        assert "narration" in no_narration.json()["detail"].lower()
        client.post(
            f"/api/audio-description/projects/{project_id}/cues",
            json={"start_seconds": 1, "end_seconds": 3, "text": "A garden at dawn."},
        )
        client.post(f"/api/audio-description/projects/{project_id}/narration", json={})
        no_ffmpeg = client.post(f"/api/audio-description/projects/{project_id}/mux")
        assert no_ffmpeg.status_code == 422
        assert "ffmpeg" in no_ffmpeg.json()["detail"].lower()

        monkeypatch.setattr(
            "avatar.services.audio_description._ffmpeg_binary", lambda settings: "ffmpeg"
        )
        monkeypatch.setattr("avatar.services.audio_description.subprocess.run", fake_run)
        assert client.get("/api/audio-description/info").json()["ffmpeg_available"] is True
        muxed = client.post(f"/api/audio-description/projects/{project_id}/mux")
        assert muxed.status_code == 200
        body = muxed.json()
        assert body["muxed_ready"] is True
        assert body["muxed_url"] == f"/api/audio-description/projects/{project_id}/muxed"
        assert body["muxed_bytes"] == len(b"fake-described-mp4")
        assert "mixed with" in body["muxed_note"].lower()
        assert len(calls) == 2
        assert "amix=inputs=2" in calls[0][calls[0].index("-filter_complex") + 1]
        assert "1:a:0" in calls[1]
        video = client.get(body["muxed_url"])
        assert video.status_code == 200
        assert video.headers["content-type"] == "video/mp4"
        assert video.content == b"fake-described-mp4"

        rerendered = client.post(
            f"/api/audio-description/projects/{project_id}/narration",
            json={"language": "en", "voice_id": "default"},
        )
        assert rerendered.status_code == 200
        rerendered_body = rerendered.json()
        assert rerendered_body["narration_ready"] is True
        assert rerendered_body["muxed_ready"] is False
        assert rerendered_body["muxed_url"] == ""
        assert client.get(f"/api/audio-description/projects/{project_id}/muxed").status_code == 404

        new_cue = client.post(
            f"/api/audio-description/projects/{project_id}/cues",
            json={"start_seconds": 9, "end_seconds": 11, "text": "A new cue added after muxing."},
        )
        assert new_cue.status_code == 201
        after_cue = client.get(f"/api/audio-description/projects/{project_id}").json()
        assert after_cue["narration_ready"] is False
        assert after_cue["narration_url"] == ""
        assert after_cue["muxed_ready"] is False
        assert after_cue["muxed_url"] == ""
        assert client.get(f"/api/audio-description/projects/{project_id}/narration").status_code == 404
        assert client.get(f"/api/audio-description/projects/{project_id}/muxed").status_code == 404

        assert client.delete(f"/api/audio-description/projects/{project_id}").status_code == 204
        assert client.get(body["muxed_url"]).status_code == 404
    app.dependency_overrides.clear()


def test_audio_description_import_srt_appends_and_replaces(tmp_path: Path) -> None:
    app = create_app(_settings(tmp_path))
    with TestClient(app) as client:
        created = client.post(
            "/api/audio-description/projects",
            data={"title": "Import film", "duration_seconds": "20"},
            files={"video": ("import.mp4", b"fake-mp4-bytes", "video/mp4")},
        )
        assert created.status_code == 201
        project_id = created.json()["id"]
        client.post(
            f"/api/audio-description/projects/{project_id}/cues",
            json={"start_seconds": 0, "end_seconds": 1, "text": "Opening shot."},
        )
        srt = (
            "1\n00:00:02,500 --> 00:00:05,250\nMorning light over the quiet garden.\n\n"
            "2\n00:00:06,000 --> 00:00:08,000\nA robin lands\non the wall.\n"
        )
        imported = client.post(
            f"/api/audio-description/projects/{project_id}/import-srt",
            json={"srt": srt},
        )
        assert imported.status_code == 200
        body = imported.json()
        assert [cue["order"] for cue in body["cues"]] == [1, 2, 3]
        assert [cue["start_seconds"] for cue in body["cues"]] == [0.0, 2.5, 6.0]
        assert body["cues"][1]["end_seconds"] == 5.25
        assert body["cues"][1]["text"] == "Morning light over the quiet garden."
        assert body["cues"][2]["text"] == "A robin lands on the wall."
        assert all(cue["id"].startswith("adc-") for cue in body["cues"])

        exported = client.get(f"/api/audio-description/projects/{project_id}/srt").text
        assert "00:00:02,500 --> 00:00:05,250" in exported

        replaced = client.post(
            f"/api/audio-description/projects/{project_id}/import-srt",
            json={
                "srt": "1\n00:00:10,000 --> 00:00:12,000\nOnly cue.\n",
                "append": False,
            },
        )
        assert replaced.status_code == 200
        replaced_cues = replaced.json()["cues"]
        assert len(replaced_cues) == 1
        assert replaced_cues[0]["text"] == "Only cue."
        assert replaced_cues[0]["order"] == 1

        assert (
            client.post(
                f"/api/audio-description/projects/{project_id}/import-srt",
                json={"srt": "not a subtitle file"},
            ).status_code
            == 422
        )
        assert (
            client.post(
                f"/api/audio-description/projects/{project_id}/import-srt",
                json={"srt": "1\n00:00:09,000 --> 00:00:03,000\nBackwards.\n"},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/audio-description/projects/ad-missing/import-srt",
                json={"srt": "1\n00:00:01,000 --> 00:00:02,000\nHi.\n"},
            ).status_code
            == 404
        )
    app.dependency_overrides.clear()
