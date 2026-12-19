from __future__ import annotations

import array
import io
import math
import wave
import zipfile
from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.memoir import create_export_job, get_export_job, run_export_job
from avatar.services.storybook import PARENT_CONSENT_PROMPT

PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\rIDATx\x9cc`\x00\x00"
    b"\x00\x02\x00\x01\xe5\x27\xde\xfc\x00\x00\x00\x00IEND\xaeB`\x82"
)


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


def test_memoir_chapter_ordering_photo_metadata_transcript_status_and_share(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        first = client.post(
            "/api/memoir/sessions",
            data={
                "prompt": "What was your first job?",
                "title": "First job",
                "transcript": "I worked at the bakery.",
                "transcript_source": "typed",
                "photo_captions": ["The bakery on Main Street"],
            },
            files=[
                ("audio", ("voice.wav", _wav_bytes(1.2), "audio/wav")),
                ("photos", ("old.png", PNG_BYTES, "image/png")),
            ],
        )
        assert first.status_code == 201
        first_body = first.json()
        assert first_body["title"] == "First job"
        assert first_body["order"] == 0
        assert first_body["duration_seconds"] == 1.2 and first_body["audio_seconds"] == 1.2
        assert first_body["transcript_status"] == "typed" and first_body["transcript_source"] == "typed"
        photo = first_body["photos"][0]
        assert photo["caption"] == "The bakery on Main Street"
        assert photo["added_at"] and photo["index"] == 0 and photo["bytes"] == len(PNG_BYTES)

        second = client.post(
            "/api/memoir/sessions",
            data={
                "prompt": "Tell me about the garden.",
                "audio_only_note": "",
            },
            files=[("audio", ("garden.wav", _wav_bytes(0.6), "audio/wav"))],
        )
        assert second.status_code == 201
        second_body = second.json()
        assert second_body["title"] == "Tell me about the garden."
        assert second_body["order"] == 1
        assert second_body["transcript_status"] == "none"
        assert second_body["duration_seconds"] == 0.6

        third = client.post(
            "/api/memoir/sessions",
            data={
                "prompt": "What did you learn?",
                "transcript": "Be patient with dough.",
                "transcript_source": "transcribed",
            },
        )
        assert third.status_code == 201
        third_body = third.json()
        assert third_body["order"] == 2
        assert third_body["transcript_status"] == "typed"
        assert third_body["transcript_source"] == "transcribed"

        listed = client.get("/api/memoir/sessions").json()["sessions"]
        assert [item["order"] for item in listed] == [2, 1, 0]

        # Reorder chapters explicitly; exports follow book order.
        reordered = client.put(
            "/api/memoir/sessions/order",
            json={"ids": [third_body["id"], first_body["id"], second_body["id"]]},
        )
        assert reordered.status_code == 200
        ordered = reordered.json()["sessions"]
        assert [item["id"] for item in ordered] == [
            third_body["id"],
            first_body["id"],
            second_body["id"],
        ]
        assert [item["order"] for item in ordered] == [0, 1, 2]
        assert (
            client.put(
                "/api/memoir/sessions/order",
                json={"ids": [first_body["id"], first_body["id"]]},
            ).status_code
            == 422
        )
        export_html = client.get("/api/memoir/export", params={"format": "html"}).content.decode(
            "utf-8"
        )
        assert export_html.index("What did you learn?") < export_html.index(
            "What was your first job?"
        ) < export_html.index("Tell me about the garden.")

        # Private photo endpoint serves the chapter photo.
        private_photo = client.get(f"/api/memoir/sessions/{first_body['id']}/photos/0")
        assert private_photo.status_code == 200
        assert private_photo.content == PNG_BYTES

        # Family share exposes a read-only chapter with the real-recording label.
        share_resp = client.post(
            "/api/shares",
            json={
                "resource_type": "memoir",
                "resource_id": first_body["id"],
                "label": "Bakery story",
                "password": "family",
            },
        )
        assert share_resp.status_code == 201
        share = share_resp.json()
        assert share["resource_type"] == "memoir" and share["protected"] is True
        token = share["token"]
        assert client.get(f"/api/share/{token}").status_code == 401
        shared = client.get(f"/api/share/{token}", params={"password": "family"})
        assert shared.status_code == 200
        payload = shared.json()
        assert payload["kind"] == "memoir"
        assert payload["title"] == "First job"
        assert payload["mode"] == "real_recording" and payload["synthetic"] is False
        assert payload["label"] == "Real recording (original voice)"
        assert payload["family_default"] == "real_recording"
        assert payload["has_audio"] is True and payload["duration_seconds"] == 1.2
        assert payload["photos"][0]["caption"] == "The bakery on Main Street"
        assert payload["audio_url"].startswith(f"/api/share/{token}/audio")
        assert "password=family" in payload["audio_url"]

        audio = client.get(f"/api/share/{token}/audio", params={"password": "family"})
        assert audio.status_code == 200
        assert audio.headers["x-avatar-memoir-mode"] == "real-recording"
        assert audio.content.startswith(b"RIFF")
        shared_photo = client.get(
            f"/api/share/{token}/photo/0", params={"password": "family"}
        )
        assert shared_photo.status_code == 200 and shared_photo.content == PNG_BYTES
        assert client.get(f"/api/share/{token}/audio").status_code == 401

        # Revoking the share closes the public chapter.
        assert client.delete(f"/api/shares/{share['id']}").status_code == 204
        assert (
            client.get(f"/api/share/{token}", params={"password": "family"}).status_code == 404
        )
        assert (
            client.post(
                "/api/shares",
                json={"resource_type": "memoir", "resource_id": "missing"},
            ).status_code
            == 404
        )

        # Deleting a chapter renumbers the remaining book order.
        assert client.delete(f"/api/memoir/sessions/{first_body['id']}").status_code == 204
        remaining = client.get("/api/memoir/sessions").json()["sessions"]
        assert sorted(item["order"] for item in remaining) == [0, 1]


def test_memoir_export_jobs_queued_ready_failed(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        assert (
            client.post("/api/memoir/export/jobs", json={"format": "exe"}).status_code == 422
        )
        failed_job = client.post("/api/memoir/export/jobs", json={"format": "pdf"})
        assert failed_job.status_code == 201
        assert failed_job.json()["status"] == "queued"
        failed_id = failed_job.json()["id"]
        read_failed = client.get(f"/api/memoir/export/jobs/{failed_id}").json()
        assert read_failed["status"] == "failed"
        assert "No memoir sessions" in read_failed["error"]
        assert client.get(f"/api/memoir/export/jobs/{failed_id}/download").status_code == 409

        client.post(
            "/api/memoir/sessions",
            data={"prompt": "Tell me about the river.", "transcript": "We swam every summer."},
        )
        queued = client.post("/api/memoir/export/jobs", json={"format": "zip"})
        assert queued.status_code == 201
        body = queued.json()
        assert body["status"] == "queued" and body["format"] == "zip"
        ready = client.get(f"/api/memoir/export/jobs/{body['id']}").json()
        assert ready["status"] == "ready" and ready["bytes"] > 0
        assert ready["download_url"] == f"/api/memoir/export/jobs/{body['id']}/download"
        download = client.get(ready["download_url"])
        assert download.status_code == 200
        with zipfile.ZipFile(io.BytesIO(download.content)) as archive:
            assert "manifest.json" in archive.namelist()
        jobs = client.get("/api/memoir/export/jobs").json()["jobs"]
        assert {job["id"] for job in jobs} >= {failed_id, body["id"]}
        assert client.get("/api/memoir/export/jobs/missing").status_code == 404

    # Service-level transition checks: queued -> ready and queued -> failed.
    job = create_export_job(settings, "md")
    assert job["status"] == "queued" and get_export_job(settings, job["id"])["status"] == "queued"
    done = run_export_job(settings, job["id"])
    assert done is not None and done["status"] == "ready" and done["filename"] == "memoir-book.md"
    assert run_export_job(settings, "missing") is None


def test_memoir_estate_defaults_labels_and_contact_validation(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        initial = client.get("/api/memoir/estate").json()
        assert initial["trigger"] == "none"
        assert initial["posthumous_playback_enabled"] is False
        assert initial["labels"]["real_recording"] == "Real recording (original voice)"
        assert "synthetic" in initial["labels"]["generated_in_style"].lower()
        assert "Nothing plays" in initial["consequences"]["posthumous_off"]
        assert "labelled" in initial["consequences"]["generated_in_style"]

        # Enabling posthumous playback requires a verified executor.
        assert (
            client.put(
                "/api/memoir/estate", json={"posthumous_playback_enabled": True}
            ).status_code
            == 422
        )
        assert (
            client.put(
                "/api/memoir/estate",
                json={
                    "posthumous_playback_enabled": True,
                    "executor_name": "Sam",
                    "executor_contact": "   ",
                },
            ).status_code
            == 422
        )
        # A documented trigger requires both executor and next of kin.
        confirmed_executor = {
            "executor_name": "Sam",
            "executor_contact": "sam@example.test",
            "authority_confirmed": True,
        }
        assert (
            client.put(
                "/api/memoir/estate",
                json={**confirmed_executor, "trigger": "documented_instruction"},
            ).status_code
            == 422
        )
        saved = client.put(
            "/api/memoir/estate",
            json={
                **confirmed_executor,
                "trusted_contact_name": "Lee",
                "trusted_contact_contact": "lee@example.test",
                "documented_instruction": "Play when I have died; verify with Sam.",
                "trigger": "documented_instruction",
                "posthumous_playback_enabled": True,
            },
        )
        assert saved.status_code == 200
        estate = saved.json()
        assert estate["posthumous_playback_enabled"] is True
        assert estate["trigger"] == "documented_instruction"
        assert estate["labels"]["real_recording"] == "Real recording (original voice)"

        # Guest cannot trigger posthumous playback; verified executor can.
        guest = client.post(
            "/api/memoir/estate/access",
            json={"requester": "guest", "trigger": "documented_instruction", "playback": "real_recording"},
        ).json()
        assert guest["allowed"] is False
        executor = client.post(
            "/api/memoir/estate/access",
            json={
                "requester": "executor",
                "trigger": "documented_instruction",
                "playback": "real_recording",
            },
        ).json()
        assert executor["allowed"] is True and executor["real_recording"] is True
        assert executor["label"] == "Real recording (original voice)"
        synthetic = client.post(
            "/api/memoir/estate/access",
            json={
                "requester": "executor",
                "trigger": "documented_instruction",
                "playback": "generated_in_style",
            },
        ).json()
        assert synthetic["allowed"] is True and synthetic["real_recording"] is False
        assert "synthetic" in synthetic["label"].lower()
        assert "must always carry its label" in synthetic["reason"]
        assert client.post(
            "/api/memoir/estate/access",
            json={"requester": "executor", "trigger": "none", "playback": "generated_in_style"},
        ).json()["real_recording"] is False


def test_storybook_child_voice_refusal_themes_editing_and_docent_unapproved(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        client.put("/api/storybook/settings", json={"banned_words": ["Monster"]})
        themes = client.get("/api/storybook/themes").json()["themes"]
        assert {"bedtime", "courage", "sharing", "curiosity", "nature"} <= {
            item["id"] for item in themes
        }
        sample = _wav_bytes(0.5)
        for data in (
            {"consent": "true", "attestation": PARENT_CONSENT_PROMPT, "subject_is_child": "true"},
            {"consent": "true", "attestation": PARENT_CONSENT_PROMPT, "subject_age": "9"},
            {
                "consent": "true",
                "attestation": PARENT_CONSENT_PROMPT,
                "narrator_is_parent": "false",
            },
        ):
            refused = client.post(
                "/api/storybook/voices",
                files={"audio": ("child.wav", sample, "audio/wav")},
                data=data,
            )
            assert refused.status_code == 403
            assert "never cloned" in refused.json()["detail"]
        assert client.get("/api/storybook/voices").json()["available"] is False

        created = client.post(
            "/api/storybook/stories",
            json={"theme": "courage", "child_name": "Mia", "lesson": "try one small step"},
        ).json()
        story_id = created["id"]
        edited = client.put(
            f"/api/storybook/stories/{story_id}",
            json={"title": "Mia's brave morning", "lines": ["Mia took one small step.", "It felt good."]},
        )
        assert edited.status_code == 200
        assert edited.json()["title"] == "Mia's brave morning"
        assert edited.json()["lines"] == ["Mia took one small step.", "It felt good."]
        assert (
            client.put(f"/api/storybook/stories/{story_id}", json={"lines": []}).status_code == 422
        )
        assert (
            client.put(
                f"/api/storybook/stories/{story_id}", json={"lines": ["A friendly monster"]}
            ).status_code
            == 422
        )
        assert (
            client.put("/api/storybook/stories/missing", json={"title": "x"}).status_code == 404
        )

        # Docent: editing an approved item sends it back to the queue, so it stops answering.
        item = client.post(
            "/api/docent/corpus",
            json={
                "question": "When was the tower built?",
                "answer": "The tower was built in 1890.",
                "source_title": "Curator guide",
                "curator_name": "Dr Curator",
                "approved": True,
            },
        ).json()
        assert (
            client.post("/api/docent/ask", json={"question": "When was the tower built?"}).json()[
                "answered"
            ]
            is True
        )
        updated = client.put(
            f"/api/docent/corpus/{item['id']}",
            json={"answer": "The tower was built in 1891."},
        )
        assert updated.status_code == 200
        assert updated.json()["approved"] is False and updated.json()["approved_by"] is None
        pending = client.post(
            "/api/docent/ask", json={"question": "When was the tower built?"}
        ).json()
        assert pending["answered"] is False and pending["citations"] == []
        assert (
            client.put(
                f"/api/docent/corpus/{item['id']}", json={"source_url": "javascript:alert(1)"}
            ).status_code
            == 422
        )
        assert client.put("/api/docent/corpus/missing", json={"answer": "x"}).status_code == 404
        report = client.get("/api/docent/report").json()
        assert report["total_questions"] == 2 and report["answered"] == 1
        assert report["coverage_percent"] == 50.0
        assert report["top_unanswered"][0]["question"] == "when was the tower built"


def test_visitor_kiosk_docent_experience_and_care_handoff_notes(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        for page_path in ("/kiosk", "/docent/main"):
            page = client.get(page_path)
            assert page.status_code == 200
            html = page.text
            assert "AI-generated" in html
            assert "/api/docent/pack" in html and "/api/docent/ask" in html
            assert "approved_only=true" in html
            assert "chip" in html and "sources" in html and "staff-contact" in html
            assert "IDLE_MS" in html and "Session reset after idle time" in html
            assert "/api/docent/transparency" in html
            assert "fetch('/api/kiosk/sessions/" in html
        assert client.get("/api/kiosk/config").json()["mode"] == "kiosk"

        # Care runner: camera stays off; handoff notes are returned to staff but not stored
        # unless transcript retention is explicitly opted in.
        assert (
            client.post(
                "/api/reminiscence/sessions",
                data={"theme": "childhood", "staff_name": "", "handoff_notes": "Calm mood"},
            ).status_code
            == 422
        )
        first = client.post(
            "/api/reminiscence/sessions",
            data={
                "theme": "childhood",
                "staff_name": "Nurse Lee",
                "transcript": "She remembered hopscotch.",
                "handoff_notes": "Calm mood; offer a quiet break next time.",
                "music_title": "Blue Skies",
            },
        )
        assert first.status_code == 201
        first_body = first.json()
        assert first_body["handoff"]["camera_recording"] is False
        assert first_body["handoff"]["notes"] == "Calm mood; offer a quiet break next time."
        assert first_body["handoff"]["notes_stored"] is False
        assert first_body["handoff_notes"] is None
        assert first_body["transcript_retained"] is False
        assert first_body["stats"]["camera_recordings"] == 0
        assert "hopscotch" not in (settings.home / "reminiscence" / "sessions.json").read_text(
            encoding="utf-8"
        )

        assert (
            client.put(
                "/api/reminiscence/settings",
                json={"transcript_retention": True, "staff_name": "Nurse Lee"},
            ).status_code
            == 200
        )
        second = client.post(
            "/api/reminiscence/sessions",
            data={
                "theme": "family",
                "staff_name": "Nurse Lee",
                "transcript": "Sunday dinners.",
                "handoff_notes": "Enjoyed the photo.",
            },
        )
        assert second.status_code == 201
        second_body = second.json()
        assert second_body["handoff"]["notes"] == "Enjoyed the photo."
        assert second_body["handoff"]["notes_stored"] is True
        assert second_body["handoff_notes"] == "Enjoyed the photo."
        assert second_body["stats"]["camera_recordings"] == 0
        assert second_body["stats"]["transcripts_retained"] == 1
