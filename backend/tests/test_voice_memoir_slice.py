from __future__ import annotations

import array
import io
import json
import math
import wave
import zipfile
from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def _settings(tmp_path: Path) -> Settings:
    return Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]


def _wav_bytes(seconds: float = 1.2, rate: int = 16000) -> bytes:
    samples = array.array("h")
    total = int(seconds * rate)
    for index in range(total):
        position = index / rate
        value = int(9000 * math.sin(2 * math.pi * 220 * position)) if 0.2 <= position < 0.8 else 0
        samples.append(value)
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(rate)
        handle.writeframes(samples.tobytes())
    return buffer.getvalue()


PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\rIDATx\x9cc`\x00\x00"
    b"\x00\x02\x00\x01\xe5\x27\xde\xfc\x00\x00\x00\x00IEND\xaeB`\x82"
)


def test_voice_qa_and_style_guard(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        wav = _wav_bytes()
        response = client.post(
            "/api/voice/qa",
            files={"audio": ("voice.wav", wav, "audio/wav")},
            data={
                "transcript": "I am begging you, please, please help me.",
                "rtf": "1.4",
                "first_audio_ms": "800",
            },
        )
        assert response.status_code == 200
        report = response.json()
        assert report["duration_seconds"] == 1.2
        assert report["rtf"]["status"] == "slow"
        assert report["first_audio_ms"]["status"] == "ok"
        assert report["loudness"]["target_rms_dbfs"] == -16.0
        assert "not a listening-panel" in report["mos_method"]
        assert 1.0 <= report["estimated_mos"] <= 5.0
        assert report["prosody_guard"]["allowed"] is False
        assert {item["category"] for item in report["prosody_guard"]["violations"]} >= {"pleading"}

        ok = client.post(
            "/api/voice/qa",
            files={"audio": ("voice.wav", wav, "audio/wav")},
            data={
                "transcript": "Welcome to the gallery tour.",
                "rtf": "0.6",
                "first_audio_ms": "450",
            },
        ).json()
        assert ok["prosody_guard"]["allowed"] is True
        assert ok["rtf"]["status"] == "ok" and ok["first_audio_ms"]["status"] == "ok"
        assert ok["speaking_rate"]["words"] == 5

        assert (
            client.post(
                "/api/voice/qa",
                files={"audio": ("voice.webm", b"webm", "audio/webm")},
            ).status_code
            == 415
        )
        assert (
            client.post(
                "/api/voice/qa",
                files={"audio": ("voice.wav", b"not-a-wav", "audio/wav")},
            ).status_code
            == 422
        )

        clean = client.post(
            "/api/voice/style-check", json={"text": "Let us take a calm breath.", "style": "warm"}
        ).json()
        assert clean["allowed"] is True and clean["style"] == "warm"
        banned = client.post(
            "/api/voice/style-check",
            json={
                "text": "After everything I have done for you, you owe me. I am crying.",
                "style": "crying",
            },
        ).json()
        assert banned["allowed"] is False and banned["text_allowed"] is False
        categories = {item["category"] for item in banned["violations"]}
        assert {"banned_style", "guilt-coded", "crying"} <= categories
        unsupported = client.post(
            "/api/voice/style-check", json={"text": "Hello", "style": "sultry"}
        ).json()
        assert unsupported["allowed"] is False
        assert client.post("/api/voice/style-check", json={"text": " "}).status_code == 422

        audit = client.get("/api/audit?event=voice_qa").json()
        assert len(audit) == 2 and "transcript" not in audit[0]


def test_memoir_studio_sessions_consent_and_exports(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        prompts = client.get("/api/memoir/prompts?week=2026-W01").json()
        assert prompts["week"] == "2026-W01"
        assert prompts["total"] == 52 and len(prompts["all_prompts"]) == 52
        assert prompts["prompt"] == prompts["all_prompts"][0]
        assert client.get("/api/memoir/prompts?week=bad").status_code == 422

        defaults = client.get("/api/memoir/settings").json()
        assert defaults["synthetic_answers_consent"] is False
        assert defaults["family_default"] == "real_recording"
        assert defaults["executor"]["name"] == ""

        # Executor access needs explicit confirmed authority and contact details.
        assert (
            client.put(
                "/api/memoir/settings",
                json={"executor_name": "Sam", "executor_contact": "sam@example.test"},
            ).status_code
            == 422
        )
        assert (
            client.put(
                "/api/memoir/settings",
                json={"executor_name": "Sam", "executor_authority_confirmed": True},
            ).status_code
            == 422
        )
        updated = client.put(
            "/api/memoir/settings",
            json={
                "executor_name": "Sam",
                "executor_relationship": "Daughter",
                "executor_contact": "sam@example.test",
                "executor_authority_confirmed": True,
                "next_of_kin_name": "Alex",
                "next_of_kin_contact": "+1-555-0100",
                "retention_years": 25,
            },
        )
        assert updated.status_code == 200
        assert updated.json()["executor"]["authority_confirmed"] is True
        assert updated.json()["retention_years"] == 25

        wav = _wav_bytes(0.6)
        created = client.post(
            "/api/memoir/sessions",
            data={
                "prompt": "What is your earliest memory of home?",
                "transcript": "The kitchen always smelled of bread on Sundays.",
            },
            files=[
                ("audio", ("answer.wav", wav, "audio/wav")),
                ("photos", ("kitchen.png", PNG_BYTES, "image/png")),
            ],
        )
        assert created.status_code == 201
        record = created.json()
        session_id = record["id"]
        assert record["kind"] == "real_recording"
        assert record["synthetic_answers"] is False
        assert record["has_audio"] is True and record["audio_bytes"] == len(wav)
        assert len(record["photos"]) == 1
        assert record["transcript"].startswith("The kitchen")

        listed = client.get("/api/memoir/sessions").json()["sessions"]
        assert [item["id"] for item in listed] == [session_id]
        assert client.get(f"/api/memoir/sessions/{session_id}").json()["prompt"] == record["prompt"]
        assert client.get("/api/memoir/sessions/missing").status_code == 404

        real_audio = client.get(f"/api/memoir/sessions/{session_id}/audio")
        assert real_audio.status_code == 200
        assert real_audio.headers["x-avatar-memoir-mode"] == "real-recording"
        assert real_audio.content == wav

        # Synthetic answers stay off until explicit consent.
        assert (
            client.get(f"/api/memoir/sessions/{session_id}/audio?synthetic=true").status_code == 403
        )
        assert (
            client.put("/api/memoir/settings", json={"synthetic_answers_consent": True}).json()[
                "synthetic_answers_consent"
            ]
            is True
        )
        synthetic = client.get(f"/api/memoir/sessions/{session_id}/audio?synthetic=true")
        assert synthetic.status_code == 200 and synthetic.json()["mode"] == "synthetic"

        markdown = client.get("/api/memoir/export?format=md")
        assert markdown.status_code == 200 and b"Memoir book" in markdown.content
        assert b"audio/" in markdown.content
        ebook = client.get("/api/memoir/export?format=html")
        assert ebook.status_code == 200 and b"<!doctype html>" in ebook.content
        pdf = client.get("/api/memoir/export?format=pdf")
        assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
        exported_json = client.get("/api/memoir/export?format=json").json()
        assert exported_json["version"] == "avatar-memoir-v1"
        assert exported_json["sessions"][0]["id"] == session_id

        archive_response = client.get("/api/memoir/export?format=zip")
        assert archive_response.status_code == 200
        with zipfile.ZipFile(io.BytesIO(archive_response.content)) as archive:
            names = set(archive.namelist())
            assert {"manifest.json", "book.md", "book.html", "book.pdf", "playlist.m3u"} <= names
            assert f"audio/{session_id}.wav" in names
            assert f"photos/{session_id}/photo-1.png" in names
            manifest = json.loads(archive.read("manifest.json"))
            assert manifest["family_default"] == "real_recording"
            assert manifest["contains_real_recordings"] is True
            assert manifest["synthetic_answers_consent"] is True
            assert f"audio/{session_id}.wav" in archive.read("playlist.m3u").decode("utf-8")
        assert client.get("/api/memoir/export?format=exe").status_code == 422

        assert client.delete(f"/api/memoir/sessions/{session_id}").status_code == 204
        assert client.get(f"/api/memoir/sessions/{session_id}").status_code == 404
        assert client.get(f"/api/memoir/sessions/{session_id}/audio").status_code == 404
        assert client.get("/api/memoir/export?format=md").status_code == 422
        assert not (settings.home / "memoir" / "sessions" / session_id).exists()

        audit = {item["event"] for item in client.get("/api/audit?limit=50").json()}
        assert {
            "memoir_settings",
            "memoir_session",
            "memoir_export",
            "memoir_session_deleted",
        } <= audit


def test_reminiscence_sessions_stats_only_default(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        themes = client.get("/api/reminiscence/themes").json()["themes"]
        assert {"childhood", "family", "career", "music", "traditions", "hobbies"} <= {
            item["id"] for item in themes
        }
        assert client.get("/api/reminiscence/settings").json()["transcript_retention"] is False

        assert (
            client.post("/api/reminiscence/sessions", data={"theme": "childhood"}).status_code
            == 422
        )
        assert (
            client.post(
                "/api/reminiscence/sessions",
                data={"theme": "childhood", "staff_name": "Nurse Lee", "camera_recording": "true"},
            ).status_code
            == 400
        )
        assert (
            client.post(
                "/api/reminiscence/sessions",
                data={"theme": "not-a-theme", "staff_name": "Nurse Lee"},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/reminiscence/sessions",
                data={"theme": "childhood", "staff_name": "Nurse Lee"},
                files={"photo": ("bad.txt", b"x", "text/plain")},
            ).status_code
            == 415
        )

        first = client.post(
            "/api/reminiscence/sessions",
            data={
                "theme": "childhood",
                "staff_name": "Nurse Lee",
                "transcript": "We talked about playing hopscotch after school.",
            },
            files={"photo": ("old.png", PNG_BYTES, "image/png")},
        )
        assert first.status_code == 201
        body = first.json()
        assert body["transcript_retained"] is False
        assert body["transcript_preview"] is None
        assert body["photo_present"] is True and body["photo_bytes"] == len(PNG_BYTES)
        assert body["handoff"]["to"] == "Nurse Lee"
        assert body["handoff"]["camera_recording"] is False
        assert body["handoff"]["retention"].startswith("usage stats only")
        assert body["stats"]["sessions_total"] == 1
        assert body["stats"]["transcripts_retained"] == 0
        assert body["stats"]["photos_processed"] == 1
        assert body["stats"]["camera_recordings"] == 0
        session_dir = settings.home / "reminiscence" / "sessions"
        assert not session_dir.exists() or not list(session_dir.glob("*.txt"))
        stored_text = (settings.home / "reminiscence" / "sessions.json").read_text(encoding="utf-8")
        assert "hopscotch" not in stored_text

        listed = client.get("/api/reminiscence/sessions").json()["sessions"]
        assert listed[0]["id"] == body["id"] and listed[0]["transcript_preview"] is None
        stats = client.get("/api/reminiscence/stats").json()
        assert stats["sessions_total"] == 1 and stats["camera_recordings"] == 0

        opt_in = client.put(
            "/api/reminiscence/settings",
            json={"transcript_retention": True, "staff_name": "Nurse Lee"},
        )
        assert opt_in.status_code == 200 and opt_in.json()["transcript_retention"] is True
        second = client.post(
            "/api/reminiscence/sessions",
            data={
                "theme": "music",
                "transcript": "She remembered dancing in the town hall.",
                "music_title": "Blue Skies",
            },
        )
        assert second.status_code == 201
        second_body = second.json()
        assert second_body["transcript_retained"] is True
        assert second_body["transcript_preview"].startswith("She remembered dancing")
        assert second_body["music_title"] == "Blue Skies"
        assert second_body["stats"]["transcripts_retained"] == 1
        assert second_body["stats"]["music_sessions"] == 1
        retained_files = list(session_dir.glob("*.txt"))
        assert len(retained_files) == 1
        assert "town hall" in retained_files[0].read_text(encoding="utf-8")
        audit = client.get("/api/audit?event=reminiscence_session").json()
        assert len(audit) == 2 and all("transcript" not in item for item in audit)


def test_drama_pack_episodes_labels_and_guards(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        templates = client.get("/api/presenter/drama/templates").json()
        assert templates["format"] == "9:16"
        ids = {item["id"] for item in templates["templates"]}
        assert {
            "hook-turn-reveal",
            "anti-fraud-drill",
            "museum-teaser",
            "language-micro-drama",
        } <= ids
        drill = next(item for item in templates["templates"] if item["id"] == "anti-fraud-drill")
        assert drill["is_drill"] is True and len(drill["default_roles"]) == 3

        plan = client.post(
            "/api/presenter/drama/episodes",
            json={
                "template": "hook-turn-reveal",
                "topic": "a lost museum map",
                "language": "en",
                "personas": ["Mina", "Theo"],
                "episodes": 2,
                "series_title": "Map Mystery",
            },
        )
        assert plan.status_code == 200
        body = plan.json()
        assert body["format"] == "9:16" and body["episode_count"] == 2
        assert body["roles"] == ["Mina", "Theo"]
        assert body["aigc_label"]["zh"] == "AI \u751f\u6210"
        assert body["aigc_label"]["baked"] is True and body["aigc_label"]["required"] is True
        assert [scene["episode"] for scene in body["episodes"]] == [1, 2]
        for scene in body["episodes"]:
            assert scene["format"] == "9:16"
            assert scene["resolution"] == {"width": 1080, "height": 1920}
            assert [beat["beat"] for beat in scene["beats"]] == ["hook", "turn", "reveal"]
            assert [beat["speaker"] for beat in scene["beats"]] == ["Mina", "Theo", "Mina"]
            assert len(scene["subtitles"]) == 3
            assert scene["total_seconds"] == 10.5
            assert scene["ai_label_baked"] is True and scene["aigc_label"]["required"] is True
            assert scene["beats"][0]["start_seconds"] == 0.0
            assert scene["beats"][-1]["end_seconds"] == scene["total_seconds"]
        assert "(Part 1)" in body["episodes"][0]["beats"][0]["text"]
        assert "(Part 2)" in body["episodes"][1]["beats"][0]["text"]
        assert body["episodes"][0]["title"] == "Map Mystery - Episode 1"

        drill_plan = client.post(
            "/api/presenter/drama/episodes",
            json={"template": "anti-fraud-drill", "topic": "a surprise phone call"},
        ).json()
        assert drill_plan["is_drill"] is True
        assert drill_plan["episodes"][0]["disclosure_spoken"] is True
        assert "not a real bank or police call" in drill_plan["episodes"][0]["beats"][0]["text"]
        assert "never asks for your secret code" in drill_plan["episodes"][0]["beats"][1]["text"]

        assert (
            client.post(
                "/api/presenter/drama/episodes",
                json={"topic": "send me your OTP code"},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/presenter/drama/episodes",
                json={"topic": "A museum map", "personas": ["Only one"]},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/presenter/drama/episodes",
                json={"topic": "A museum map", "episodes": 11},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/presenter/drama/episodes",
                json={"topic": "A museum map", "template": "unknown"},
            ).status_code
            == 422
        )
        assert client.get("/api/audit?event=drama_plan").json()[0]["episodes"] == 1


def test_obs_overlay_scene_and_transparent_page(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        response = client.get(
            "/api/presenter/overlay-scene",
            params={
                "studio_url": "https://avatar.example.test/",
                "persona_name": "Lyra",
                "label": "AI-generated",
                "width": 1080,
                "height": 1920,
            },
        )
        assert response.status_code == 200
        body = response.json()
        collection = body["scene_collection"]
        assert collection["name"] == "Avatar overlay scene"
        assert collection["current_scene"] == "Avatar Presence"
        source = collection["sources"][0]
        assert source["id"] == "browser_source"
        assert source["settings"]["width"] == 1080 and source["settings"]["height"] == 1920
        assert source["settings"]["url"].startswith("https://avatar.example.test/overlay?name=Lyra")
        assert "label=AI-generated" in source["settings"]["url"]
        assert "rgba(0, 0, 0, 0)" in source["settings"]["css"]
        assert collection["scene_items"][0]["source_name"] == source["name"]
        assert collection["avatar_overlay"]["disclosure_required"] is True
        assert body["ai_label"] == "AI-generated" and len(body["guide"]) >= 4

        assert (
            client.get(
                "/api/presenter/overlay-scene", params={"studio_url": "ftp://example.test"}
            ).status_code
            == 422
        )
        assert (
            client.get(
                "/api/presenter/overlay-scene",
                params={"studio_url": "https://avatar.example.test", "width": 100},
            ).status_code
            == 422
        )

        page = client.get("/overlay")
        assert page.status_code == 200
        assert page.headers["content-type"].startswith("text/html")
        assert "background: transparent" in page.text
        assert 'id="overlay-label">AI-generated<' in page.text
        assert "avatar-overlay" in page.text and "is-speaking" in page.text
        assert "AI-generated" in page.text
        assert client.get("/api/audit?event=overlay_scene").json()[0]["width"] == 1080
