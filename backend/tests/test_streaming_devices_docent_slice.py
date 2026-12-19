from __future__ import annotations

import array
import base64
import io
import json
import wave
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.streaming_tts import split_streaming_chunks
from avatar.services.voice import VoiceUnavailable


def _settings(tmp_path: Path) -> Settings:
    return Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]


def _wav_bytes(seconds: float = 0.25, rate: int = 16000, value: int = 1000) -> bytes:
    samples = array.array("h", [value] * int(seconds * rate))
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(rate)
        handle.writeframes(samples.tobytes())
    return buffer.getvalue()


class FakeVoice:
    configured = True

    def __init__(
        self, *, fail_on: int | None = None, transcript: str = "Hello little friend"
    ) -> None:
        self.calls: list[dict[str, Any]] = []
        self.fail_on = fail_on
        self.transcript = transcript

    def synthesize(
        self,
        text: str,
        language: str = "en",
        voice_id: str = "default",
        reference_audio: tuple[str, bytes, str] | None = None,
        reference_text: str = "",
        instruct: str = "",
    ) -> bytes:
        index = len(self.calls)
        self.calls.append({"text": text, "language": language, "voice_id": voice_id})
        if self.fail_on is not None and index == self.fail_on:
            raise VoiceUnavailable("worker offline")
        return _wav_bytes()

    def transcribe(
        self, data: bytes, filename: str = "a.webm", content_type: str = ""
    ) -> dict[str, Any]:
        self.calls.append(
            {"transcribe_bytes": len(data), "filename": filename, "content_type": content_type}
        )
        return {"text": self.transcript, "language": "en"}


def test_streaming_tts_chunks_and_events(tmp_path: Path) -> None:
    try:
        split_streaming_chunks("   ")
    except ValueError:
        pass
    else:
        raise AssertionError("empty text should raise")
    chunks = split_streaming_chunks(
        "Hello there. This is a second sentence with several extra words, and a third clause "
        "to make chunking clear! Final short one.",
        max_chars=80,
        first_chars=40,
    )
    assert len(chunks) >= 2 and all(len(chunk) <= 80 for chunk in chunks)
    assert all(chunks)
    assert " ".join(chunks).split() == [
        "Hello",
        "there.",
        "This",
        "is",
        "a",
        "second",
        "sentence",
        "with",
        "several",
        "extra",
        "words,",
        "and",
        "a",
        "third",
        "clause",
        "to",
        "make",
        "chunking",
        "clear!",
        "Final",
        "short",
        "one.",
    ]

    app = create_app(_settings(tmp_path), voice=FakeVoice())  # type: ignore[arg-type]
    with TestClient(app) as client:
        response = client.post(
            "/api/tts/stream",
            json={
                "text": "Hello there. This is a second sentence with several extra words, and a "
                "third clause to make chunking clear! Final short one.",
                "language": "en",
                "max_chars": 80,
                "first_chars": 40,
            },
        )
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("application/x-ndjson")
        assert response.headers["x-avatar-streaming-tts"] == "sentence-chunks"
        events = [json.loads(line) for line in response.text.splitlines() if line.strip()]
        assert events[0]["type"] == "start"
        assert events[0]["chunk_count"] == len(events) - 2
        assert events[0]["first_chunk_chars"] <= 40
        assert events[0]["configured_max_chars"] == 80
        chunk_events = [event for event in events if event["type"] == "chunk"]
        assert chunk_events and chunk_events[0]["first_chunk"] is True
        assert all(event["first_chunk"] is False for event in chunk_events[1:])
        assert [event["index"] for event in chunk_events] == list(range(len(chunk_events)))
        for event in chunk_events:
            audio = base64.b64decode(event["audio_wav_base64"])
            assert audio.startswith(b"RIFF") and len(audio) == event["bytes"]
            assert event["synthesis_ms"] >= 0
        done = events[-1]
        assert done["type"] == "done"
        assert done["chunk_count"] == len(chunk_events)
        assert done["total_bytes"] == sum(event["bytes"] for event in chunk_events)
        assert done["total_ms"] >= 0 and done["overhead_ms"] >= 0
        assert len(app.state.voice.calls) == len(chunk_events)

        assert client.post("/api/tts/stream", json={"text": "   "}).status_code == 422
        assert (
            client.post("/api/tts/stream", json={"text": "Hello", "max_chars": 10}).status_code
            == 422
        )
        assert (
            client.post(
                "/api/tts/stream", json={"text": "Hello", "max_chars": 40, "first_chars": 80}
            ).status_code
            == 422
        )
        audit = client.get("/api/audit?event=tts_stream").json()
        assert audit and audit[0]["chunks"] == len(chunk_events)

    error_app = create_app(_settings(tmp_path / "err"), voice=FakeVoice(fail_on=1))  # type: ignore[arg-type]
    with TestClient(error_app) as client:
        response = client.post(
            "/api/tts/stream",
            json={
                "text": "Alpha beta gamma delta epsilon zeta. Eta theta iota kappa lambda mu.",
                "max_chars": 40,
                "first_chars": 25,
            },
        )
        events = [json.loads(line) for line in response.text.splitlines() if line.strip()]
        assert events[0]["type"] == "start" and events[1]["type"] == "chunk"
        assert events[-1]["type"] == "error" and events[-1]["index"] == 1
        assert events[-1]["chunks_emitted"] == 1

    silent = FakeVoice()
    silent.configured = False
    offline_app = create_app(_settings(tmp_path / "off"), voice=silent)  # type: ignore[arg-type]
    with TestClient(offline_app) as client:
        assert client.post("/api/tts/stream", json={"text": "Hello"}).status_code == 503


def test_turn_spans_opt_in_stats_otlp_and_viewer(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        assert client.get("/api/traces/settings").json() == {"enabled": False}
        full_spans = [
            {"stage": "capture", "start_ms": 0, "end_ms": 120},
            {"stage": "vad", "start_ms": 100, "end_ms": 340},
            {"stage": "asr", "start_ms": 340, "end_ms": 620},
            {"stage": "llm", "start_ms": 620, "end_ms": 1220, "attrs": {"model": "mock"}},
            {"stage": "tts", "start_ms": 1220, "end_ms": 1820},
            {"stage": "first_frame", "start_ms": 1820, "end_ms": 1850},
            {"stage": "audio_out", "start_ms": 1850, "end_ms": 2300},
        ]
        assert client.post("/api/traces/turns", json={"spans": full_spans}).status_code == 403
        assert client.put("/api/traces/settings", json={"enabled": True}).json() == {
            "enabled": True
        }

        created = client.post(
            "/api/traces/turns",
            json={"turn_id": "turn-a", "session_id": "conv-1", "spans": full_spans},
        )
        assert created.status_code == 201
        record = created.json()
        assert record["complete"] is True and record["total_ms"] == 2300
        assert record["first_frame_ms"] == 1820 and record["audio_out_end_ms"] == 2300
        assert record["stage_durations_ms"]["llm"] == 600
        assert record["spans"][3]["attrs"] == {"model": "mock"}
        assert record["gaps"] == []

        second_spans = [
            {"stage": "capture", "start_ms": 0, "end_ms": 50},
            {"stage": "vad", "start_ms": 50, "end_ms": 150},
            {"stage": "asr", "start_ms": 150, "end_ms": 250},
            {"stage": "llm", "start_ms": 250, "end_ms": 750},
            {"stage": "tts", "start_ms": 750, "end_ms": 1050},
            {"stage": "first_frame", "start_ms": 1050, "end_ms": 1100},
            {"stage": "audio_out", "start_ms": 1100, "end_ms": 1400},
        ]
        second = client.post("/api/traces/turns", json={"spans": second_spans}).json()
        assert second["total_ms"] == 1400 and second["complete"] is True

        partial = client.post(
            "/api/traces/turns",
            json={
                "spans": [
                    {"stage": "capture", "start_ms": 0, "end_ms": 90},
                    {"stage": "vad", "start_ms": 120, "end_ms": 200},
                ]
            },
        ).json()
        assert partial["complete"] is False and len(partial["gaps"]) == 1
        assert partial["gaps"][0]["gap_ms"] == 30 and partial["gap_total_ms"] == 30

        listing = client.get("/api/traces/turns").json()
        assert listing["enabled"] is True and len(listing["turns"]) == 3
        assert listing["turns"][0]["id"] == partial["id"]
        stats = listing["stats"]
        assert stats["turns"] == 3 and stats["complete_turns"] == 2
        assert stats["avg_total_ms"] == round((2300 + 1400 + 200) / 3, 2)
        assert stats["p50_total_ms"] > 0 and stats["p95_total_ms"] >= stats["p50_total_ms"]
        assert stats["first_frame"]["count"] == 2
        assert stats["stages"]["llm"]["count"] == 2 and stats["stages"]["llm"]["p50_ms"] == 550.0
        assert client.get("/api/traces/stats").json()["turns"] == 3

        otlp = client.get("/api/traces/otlp").json()
        spans = otlp["resourceSpans"][0]["scopeSpans"][0]["spans"]
        assert len(spans) == 7 + 7 + 2
        assert all(len(span["traceId"]) == 32 and len(span["spanId"]) == 16 for span in spans)
        assert any(
            attr["key"] == "stage" and attr["value"]["stringValue"] == "first_frame"
            for span in spans
            for attr in span["attributes"]
        )

        page = client.get("/traces")
        assert page.status_code == 200 and page.headers["content-type"].startswith("text/html")
        assert "Avatar turn traces" in page.text and "fetch('/api/traces/turns" in page.text
        assert "first frame" in page.text

        cleared = client.delete("/api/traces/turns").json()
        assert cleared == {"deleted": 3}
        assert client.get("/api/traces/turns").json()["turns"] == []
        assert client.get("/api/audit?event=trace_turn_recorded").json()

        # Invalid traces are rejected before storage.
        assert (
            client.post(
                "/api/traces/turns",
                json={"spans": [{"stage": "unknown", "start_ms": 0, "end_ms": 10}]},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/traces/turns",
                json={"spans": [{"stage": "capture", "start_ms": 50, "end_ms": 40}]},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/traces/turns",
                json={
                    "spans": [
                        {"stage": "vad", "start_ms": 100, "end_ms": 200},
                        {"stage": "capture", "start_ms": 0, "end_ms": 50},
                    ]
                },
            ).status_code
            == 422
        )
        assert client.post("/api/traces/turns", json={"spans": []}).status_code == 422


def test_device_bridge_pairing_offline_growth_and_guardian(tmp_path: Path) -> None:
    voice = FakeVoice(transcript="What is that?")
    app = create_app(_settings(tmp_path), voice=voice)  # type: ignore[arg-type]
    with TestClient(app) as client:
        paired = client.post(
            "/api/devices/pair",
            json={
                "name": "Mochi",
                "kind": "plush",
                "daily_limit": 3,
                "blocked_words": ["Badword"],
            },
        )
        assert paired.status_code == 201
        body = paired.json()
        device = body["device"]
        token = body["token"]
        device_id = device["id"]
        assert token and "token_hash" not in device
        assert device["personality"]["stage"] == "seedling"
        assert body["bridge"]["auth_header"] == "X-Device-Token"
        headers = {"X-Device-Token": token}
        assert (
            client.post("/api/devices/pair", json={"name": "Bad", "kind": "toaster"}).status_code
            == 422
        )
        assert (
            client.post(
                "/api/devices/pair", json={"name": "Bad", "quiet_start": "22:00"}
            ).status_code
            == 422
        )
        listed = client.get("/api/devices").json()["devices"]
        assert len(listed) == 1 and "token_hash" not in listed[0]

        bridge_url = f"/api/devices/{device_id}/bridge"
        assert client.post(bridge_url, json={"text": "Hello"}).status_code == 401
        assert (
            client.post(
                bridge_url, json={"text": "Hello"}, headers={"X-Device-Token": "wrong"}
            ).status_code
            == 401
        )
        assert (
            client.post(
                "/api/devices/dev-missing/bridge", json={"text": "Hi"}, headers=headers
            ).status_code
            == 404
        )

        first = client.post(
            bridge_url,
            json={"text": "Hello! I am happy to play a game.", "want_audio": True},
            headers=headers,
        )
        assert first.status_code == 200
        reply = first.json()
        assert reply["mode"] == "offline-local"
        assert "fun" in reply["reply"] or "game" in reply["reply"]
        assert reply["personality"]["xp"] == 1 and reply["personality"]["interactions"] == 1
        assert reply["personality"]["traits"]["playfulness"] == 1
        assert reply["stage_changed"] is False and reply["diary_entries"] == 1
        assert base64.b64decode(reply["audio_base64"]).startswith(b"RIFF")
        assert reply["audio_mime"] == "audio/wav"

        second = client.post(
            bridge_url,
            json={"text": "Thank you for being kind and helping me."},
            headers=headers,
        ).json()
        assert second["personality"]["traits"]["kindness"] == 1
        assert second["personality"]["xp"] == 2

        blocked = client.post(bridge_url, json={"text": "Badword here"}, headers=headers)
        assert blocked.status_code == 403

        diary = client.get(f"/api/devices/{device_id}/diary").json()
        assert diary["personality"]["xp"] == 2 and len(diary["diary"]) == 2
        assert "token_hash" not in diary
        assert diary["diary"][0]["said"].startswith("Hello!")

        # Quiet hours block, then clearing them allows another message up to the daily limit.
        quiet = client.put(
            f"/api/devices/{device_id}/guardian",
            json={"quiet_start": "00:00", "quiet_end": "23:59"},
        )
        assert quiet.status_code == 200 and quiet.json()["guardian"]["quiet_start"] == "00:00"
        assert client.post(bridge_url, json={"text": "Hi"}, headers=headers).status_code == 403
        client.put(
            f"/api/devices/{device_id}/guardian",
            json={"quiet_start": "", "quiet_end": "", "daily_limit": 2},
        )
        limit = client.post(bridge_url, json={"text": "Hi"}, headers=headers)
        assert limit.status_code == 429
        client.put(f"/api/devices/{device_id}/guardian", json={"daily_limit": 0})
        allowed = client.post(bridge_url, json={"text": "Why is the sky blue?"}, headers=headers)
        assert allowed.status_code == 200
        assert allowed.json()["personality"]["traits"]["curiosity"] == 1

        voice_resp = client.post(
            f"/api/devices/{device_id}/bridge/voice",
            files={"audio": ("say.webm", b"fake-webm-audio", "audio/webm")},
            data={"want_audio": "true"},
            headers=headers,
        )
        assert voice_resp.status_code == 200
        voice_body = voice_resp.json()
        assert voice_body["transcript"] == "What is that?"
        assert voice_body["reply"].startswith("What a good question")
        assert base64.b64decode(voice_body["audio_base64"]).startswith(b"RIFF")
        assert any("transcribe_bytes" in call for call in voice.calls)
        assert (
            client.post(
                f"/api/devices/{device_id}/bridge/voice",
                files={"audio": ("x.txt", b"x", "text/plain")},
                headers=headers,
            ).status_code
            == 415
        )

        assert client.delete(f"/api/devices/{device_id}").status_code == 204
        assert client.delete(f"/api/devices/{device_id}").status_code == 404
        assert client.post(bridge_url, json={"text": "Hi"}, headers=headers).status_code == 401
        events = {item["event"] for item in client.get("/api/audit?limit=50").json()}
        assert {
            "device_paired",
            "device_bridge_message",
            "device_bridge_voice",
            "device_revoked",
        } <= events


def test_docent_curator_approval_citations_report_and_transparency(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        pack = client.get("/api/docent/pack").json()
        assert pack["id"] == "main" and pack["fictional_label"].startswith("Fictional AI docent")
        assert pack["offline_lan"] is True
        updated = client.put(
            "/api/docent/pack",
            json={
                "title": "Old Town Docent",
                "venue": "Old Town Hall",
                "curator_name": "Dr Curator",
            },
        ).json()
        assert updated["title"] == "Old Town Docent" and updated["curator_name"] == "Dr Curator"
        assert client.put("/api/docent/pack", json={"title": "   "}).status_code == 422

        created = client.post(
            "/api/docent/corpus",
            json={
                "question": "When was the tower built?",
                "answer": "The tower was built in 1890.",
                "source_title": "Curator guide",
                "source_url": "https://example.test/guide",
                "curator_name": "Dr Curator",
            },
        )
        assert created.status_code == 201
        item = created.json()
        item_id = item["id"]
        assert item["approved"] is False and item["approved_by"] is None

        before = client.post(
            "/api/docent/ask", json={"question": "When was the tower built?"}
        ).json()
        assert before["answered"] is False and before["citations"] == []
        assert before["fictional_character_label"].startswith("Fictional AI docent")
        assert before["ai_label"] == "AI-generated"
        assert "curator-approved answer" in before["answer"]

        ticket = client.post(
            "/api/docent/ask", json={"question": "What is the ticket price tonight?"}
        ).json()
        assert ticket["answered"] is False

        assert (
            client.post(
                f"/api/docent/corpus/{item_id}/approve", json={"curator_name": "  "}
            ).status_code
            == 422
        )
        approved = client.post(
            f"/api/docent/corpus/{item_id}/approve", json={"curator_name": "Dr Curator"}
        )
        assert approved.status_code == 200
        assert (
            approved.json()["approved"] is True and approved.json()["approved_by"] == "Dr Curator"
        )
        assert (
            client.post(
                "/api/docent/corpus/missing/approve", json={"curator_name": "Dr Curator"}
            ).status_code
            == 404
        )

        answer = client.post("/api/docent/ask", json={"question": "When was the tower built?"})
        assert answer.status_code == 200
        body = answer.json()
        assert body["answered"] is True and body["answer"] == "The tower was built in 1890."
        citation = body["citations"][0]
        assert citation["source_title"] == "Curator guide"
        assert citation["source_url"] == "https://example.test/guide"
        assert citation["approved_by"] == "Dr Curator" and citation["item_id"] == item_id
        assert body["ai_label"] == "AI-generated"

        # Second ask increments the top question count; unapproved items are never used.
        client.post("/api/docent/ask", json={"question": "When was the tower built?"})
        pending = client.post(
            "/api/docent/corpus",
            json={
                "question": "Who painted the ceiling?",
                "answer": "A local artist.",
                "source_title": "Unreviewed note",
                "curator_name": "Volunteer",
            },
        ).json()
        assert pending["approved"] is False
        unapproved_answer = client.post(
            "/api/docent/ask", json={"question": "Who painted the ceiling?"}
        ).json()
        assert unapproved_answer["answered"] is False

        report = client.get("/api/docent/report").json()
        assert report["total_questions"] == 5
        assert report["answered"] == 2 and report["unanswered"] == 3
        assert report["approved_items"] == 1 and report["total_items"] == 2
        assert report["top_questions"][0]["question"] == "when was the tower built"
        assert report["top_questions"][0]["count"] == 3
        assert report["top_questions"][0]["answered"] == 2

        transparency = client.get("/api/docent/transparency")
        assert transparency.status_code == 200
        record = transparency.json()
        assert record["format"] == "avatar-docent-transparency-v1"
        assert (
            record["fictional_character"] is True
            and record["never_real_staff_or_real_people"] is True
        )
        assert record["curator_review"] == {
            "required": True,
            "approved_items": 1,
            "pending_items": 1,
        }
        assert record["staff_visible_citations"] is True and record["offline_lan"] is True
        assert (
            record["data_leaves_site"] is False
            and record["sources"][0]["source_title"] == "Curator guide"
        )
        assert record["top_questions"][0]["count"] == 3

        entry = client.get(
            "/api/docent/entry", params={"studio_url": "https://museum.example.test/"}
        ).json()
        assert entry["entry_url"] == "https://museum.example.test/docent/main"
        assert entry["qr_payload"] == entry["entry_url"]
        assert entry["nfc_ndef_record"] == {
            "tnf": 1,
            "type": "U",
            "payload": "https://museum.example.test/docent/main",
        }
        assert entry["offline_lan"] is True and entry["ai_label"] == "AI-generated"
        assert (
            client.get("/api/docent/entry", params={"studio_url": "ftp://bad"}).status_code == 422
        )

        assert (
            client.post(
                "/api/docent/corpus",
                json={
                    "question": "Q",
                    "answer": "A",
                    "source_title": "S",
                    "source_url": "javascript:alert(1)",
                    "curator_name": "C",
                },
            ).status_code
            == 422
        )
        assert (
            client.get("/api/docent/corpus", params={"approved_only": "true"}).json()["items"][0][
                "id"
            ]
            == item_id
        )
        assert client.delete(f"/api/docent/corpus/{item_id}").status_code == 204
        assert client.delete(f"/api/docent/corpus/{item_id}").status_code == 404
        assert (
            client.get("/api/docent/corpus", params={"approved_only": "true"}).json()["items"] == []
        )
        events = {item["event"] for item in client.get("/api/audit?limit=100").json()}
        assert {
            "docent_item_added",
            "docent_item_approved",
            "docent_question",
            "docent_transparency_export",
        } <= events


def test_china_vertical_packs_and_compliance(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        listing = client.get("/api/china-packs").json()
        assert {"tourism-audio-guide", "vocational-training", "elder-care"} == {
            item["id"] for item in listing["packs"]
        }
        assert listing["ai_label"] == "AI \u751f\u6210"
        assert (
            listing["spoken_notice"]
            == "\u672c\u5185\u5bb9\u7531\u4eba\u5de5\u667a\u80fd\u751f\u6210\u3002"
        )
        assert all(item["offline_lan"] for item in listing["packs"])

        tourism = client.post(
            "/api/china-packs/tourism-audio-guide/plan",
            json={"venue_name": "West Lake Museum", "language": "zh-CN"},
        )
        assert tourism.status_code == 200
        plan = tourism.json()
        assert plan["pack_id"] == "tourism-audio-guide" and plan["language"] == "zh-CN"
        assert "West Lake Museum" in plan["title"] and len(plan["stops"]) == 2
        assert plan["compliance"]["ai_label"] == "AI \u751f\u6210"
        assert (
            plan["compliance"]["spoken_notice"]
            == "\u672c\u5185\u5bb9\u7531\u4eba\u5de5\u667a\u80fd\u751f\u6210\u3002"
        )
        assert plan["compliance"]["spoken_notice_required"] is True
        assert plan["compliance"]["visible_label_required"] is True
        assert plan["compliance"]["curator_approval_required"] is True
        assert plan["compliance"]["offline_lan"] is True
        assert plan["compliance"]["minors_guardian_consent_under_14"] is True
        assert any("ticket prices" in claim for claim in plan["compliance"]["prohibited_claims"])
        assert plan["deployment"]["data_leaves_site"] is False
        assert len(plan["rollout_checklist"]) == 4
        assert plan["guide_prompt"]

        vocational = client.post(
            "/api/china-packs/vocational-training/plan",
            json={"title": "Service Desk Practice", "language": "en"},
        ).json()
        assert vocational["pack_id"] == "vocational-training" and vocational["language"] == "en"
        assert vocational["compliance"]["curator_approval_required"] is False
        assert any(
            "certification" in claim for claim in vocational["compliance"]["prohibited_claims"]
        )
        assert len(vocational["stops"]) == 2

        elder = client.post("/api/china-packs/elder-care/plan", json={}).json()
        assert elder["pack_id"] == "elder-care" and elder["language"] == "zh-CN"
        assert any("medication" in claim for claim in elder["compliance"]["prohibited_claims"])
        assert any(stop["key"] == "anti-fraud" for stop in elder["stops"])
        assert elder["compliance"]["human_escalation_required"] is True
        assert elder["compliance"]["no_emotional_retention"] is True

        assert client.post("/api/china-packs/unknown/plan", json={}).status_code == 422
        assert (
            client.post("/api/china-packs/elder-care/plan", json={"language": "fr"}).status_code
            == 422
        )
        audit = client.get("/api/audit?event=china_pack_plan").json()
        assert len(audit) == 3 and {item["pack_id"] for item in audit} == {
            "tourism-audio-guide",
            "vocational-training",
            "elder-care",
        }
