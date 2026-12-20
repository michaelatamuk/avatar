from __future__ import annotations

import array
import io
import json
import wave
import zipfile
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.storybook import PARENT_CONSENT_PROMPT


def _settings(tmp_path: Path) -> Settings:
    return Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]


def _wav_bytes(seconds: float = 0.5, rate: int = 16000, value: int = 1200) -> bytes:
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

    def __init__(self, fail: bool = False) -> None:
        self.calls: list[dict[str, Any]] = []
        self.fail = fail

    def synthesize(
        self,
        text: str,
        language: str = "en",
        voice_id: str = "default",
        reference_audio: tuple[str, bytes, str] | None = None,
        reference_text: str = "",
        instruct: str = "",
    ) -> bytes:
        if self.fail:
            from avatar.services.voice import VoiceUnavailable

            raise VoiceUnavailable("worker offline")
        self.calls.append(
            {
                "text": text,
                "language": language,
                "reference": reference_audio[0] if reference_audio else None,
                "instruct": instruct,
            }
        )
        return _wav_bytes(0.5)


def test_meeting_kit_labels_disclosure_and_scene(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        presets = client.get("/api/presenter/meeting-presets").json()["presets"]
        assert {"zoom", "teams", "discord", "meet"} == {item["id"] for item in presets}
        assert all(item["visible_ai_label_required"] for item in presets)
        assert all(item["spoken_disclosure_required"] for item in presets)

        response = client.get(
            "/api/presenter/meeting-kit",
            params={
                "studio_url": "https://avatar.example.test/",
                "platform": "teams",
                "persona_name": "Lyra",
                "label": "AI-generated",
            },
        )
        assert response.status_code == 200
        kit = response.json()
        assert kit["platform"] == "teams" and kit["platform_name"] == "Microsoft Teams"
        assert kit["camera_source"] == "OBS Virtual Camera"
        identity = kit["meeting_identity"]
        assert identity["display_name"] == "Lyra (AI-generated)"
        assert "AI-generated avatar" in identity["spoken_disclosure"]
        assert identity["visible_ai_label_required"] is True
        assert identity["spoken_disclosure_required"] is True
        assert len(identity["identity_flows"]) >= 4
        source = kit["scene_collection"]["sources"][0]
        assert source["settings"]["url"].startswith("https://avatar.example.test/overlay?name=Lyra")
        assert kit["scene_collection"]["avatar_overlay"]["disclosure_required"] is True
        assert any("display name" in step.lower() for step in kit["steps"])
        assert len(kit["guide"]) >= 7

        assert (
            client.get(
                "/api/presenter/meeting-kit",
                params={"studio_url": "https://avatar.example.test", "platform": "unknown"},
            ).status_code
            == 422
        )
        assert (
            client.get(
                "/api/presenter/meeting-kit",
                params={"studio_url": "ftp://bad.example.test", "platform": "zoom"},
            ).status_code
            == 422
        )
        audit = client.get("/api/audit?event=meeting_kit").json()
        assert audit and audit[0]["platform"] == "teams" and audit[0]["label"] == "AI-generated"


def test_temporal_facts_opt_in_supersession_and_citations(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        assert client.get("/api/temporal-facts/settings").json() == {"enabled": False}
        fact_body = {
            "persona_id": "nova",
            "subject": "Alex",
            "attribute": "city",
            "value": "Paris",
            "valid_from": "2024-01-01",
            "citation_quote": "I grew up in Paris.",
            "citation_id": "msg-1",
        }
        assert client.post("/api/temporal-facts", json=fact_body).status_code == 403
        assert client.get("/api/temporal-facts", params={"persona_id": "nova"}).status_code == 403

        assert client.put("/api/temporal-facts/settings", json={"enabled": True}).json() == {
            "enabled": True
        }
        first = client.post("/api/temporal-facts", json=fact_body)
        assert first.status_code == 201
        paris = first.json()
        assert paris["active"] is True and paris["supersedes"] is None
        assert paris["citation"] == {"source": "msg-1", "quote": "I grew up in Paris."}
        assert paris["valid_to"] is None

        second = client.post(
            "/api/temporal-facts",
            json={
                **fact_body,
                "value": "Lyon",
                "valid_from": "2025-06-01T10:00:00Z",
                "citation_quote": "We moved to Lyon last summer.",
                "citation_id": "msg-9",
            },
        )
        assert second.status_code == 201
        lyon = second.json()
        assert lyon["active"] is True and lyon["supersedes"] == paris["id"]
        assert lyon["valid_from"].startswith("2025-06-01T10:00:00")

        timeline = client.get(
            "/api/temporal-facts",
            params={"persona_id": "nova", "subject": "Alex", "attribute": "city"},
        ).json()
        assert timeline["mode"] == "timeline" and timeline["count"] == 2
        group = timeline["groups"][0]
        assert group["changed"] is True
        assert group["current"]["value"] == "Lyon"
        history = group["history"]
        assert [item["value"] for item in history] == ["Paris", "Lyon"]
        assert history[0]["active"] is False
        assert history[0]["superseded_by"] == lyon["id"]
        assert history[0]["valid_to"].startswith("2025-06-01T10:00:00")
        assert history[0]["citation"]["quote"] == "I grew up in Paris."

        as_of = client.get(
            "/api/temporal-facts", params={"persona_id": "nova", "at": "2024-06-01"}
        ).json()
        assert as_of["mode"] == "as_of" and as_of["count"] == 1
        assert as_of["groups"][0]["current"]["value"] == "Paris"
        before = client.get(
            "/api/temporal-facts", params={"persona_id": "nova", "at": "2023-01-01"}
        ).json()
        assert before["count"] == 0
        found = client.get("/api/temporal-facts", params={"persona_id": "nova", "q": "lyon"}).json()
        assert found["count"] == 1 and found["facts"][0]["value"] == "Lyon"

        # Newer facts cannot move backwards in time; citations are mandatory.
        backwards = client.post(
            "/api/temporal-facts", json={**fact_body, "value": "Nice", "valid_from": "2024-06-01"}
        )
        assert backwards.status_code == 422
        missing_citation = client.post(
            "/api/temporal-facts", json={**fact_body, "citation_quote": "   "}
        )
        assert missing_citation.status_code == 422
        assert client.get("/api/temporal-facts", params={"at": "not-a-date"}).status_code == 422

        assert client.delete(f"/api/temporal-facts/{paris['id']}").status_code == 204
        assert client.delete(f"/api/temporal-facts/{paris['id']}").status_code == 404
        remaining = client.get("/api/temporal-facts", params={"persona_id": "nova"}).json()
        assert remaining["count"] == 1 and remaining["facts"][0]["value"] == "Lyon"
        audit = client.get("/api/audit?event=temporal_fact_added").json()
        assert len(audit) == 2 and all("value" not in item for item in audit)


def test_multi_roleplay_sessions_and_screen_aware_cards(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        scenarios = client.get("/api/roleplay/scenarios").json()["scenarios"]
        assert {"buying-committee", "family-mediation", "shift-handover"} == {
            item["id"] for item in scenarios
        }
        assert all(len(item["roles"]) == 3 for item in scenarios)

        notes = "Slide 1: ROI in 18 months. Slide 2: rollout plan and training."
        created = client.post(
            "/api/roleplay/sessions",
            json={
                "scenario": "buying-committee",
                "shared_slide_notes": notes,
            },
        )
        assert created.status_code == 201
        session = created.json()
        session_id = session["id"]
        assert session["screen_aware"] is True and len(session["role_cards"]) == 3
        for card in session["role_cards"]:
            prompt = card["system_prompt"]
            assert "Shared slide/demo notes" in prompt
            assert "ROI in 18 months" in prompt
            assert "never claim to be a real person" in prompt
            assert card["name"] and card["brief"]
        assert session["next_role"] == "Economic Buyer" and session["next_role_index"] == 0

        turn = client.post(
            f"/api/roleplay/sessions/{session_id}/turns",
            json={"speaker": "You", "text": "Thanks. Our proposal cuts wait time by half."},
        )
        assert turn.status_code == 200
        after = turn.json()
        assert after["turns"][0]["speaker"] == "You"
        assert after["next_role"] == "Technical Lead" and after["next_role_index"] == 1
        role_turn = client.post(
            f"/api/roleplay/sessions/{session_id}/turns",
            json={"speaker": "technical lead", "text": "How does it fit our current stack?"},
        ).json()
        assert role_turn["turns"][1]["speaker"] == "Technical Lead"
        assert role_turn["next_role"] == "End User Champion"

        bad_speaker = client.post(
            f"/api/roleplay/sessions/{session_id}/turns",
            json={"speaker": "Stranger", "text": "Hello"},
        )
        assert bad_speaker.status_code == 422
        assert (
            client.post(
                f"/api/roleplay/sessions/{session_id}/turns",
                json={"speaker": "You", "text": "   "},
            ).status_code
            == 422
        )

        closed = client.post(f"/api/roleplay/sessions/{session_id}/close").json()
        assert closed["closed"] is True
        assert closed["debrief"]["turns"] == 2
        assert sorted(closed["debrief"]["roles_practised"]) == ["Technical Lead", "You"]
        assert (
            client.post(
                f"/api/roleplay/sessions/{session_id}/turns",
                json={"speaker": "You", "text": "One more"},
            ).status_code
            == 422
        )

        custom = client.post(
            "/api/roleplay/sessions",
            json={
                "scenario": "shift-handover",
                "custom_roles": [
                    {
                        "name": "Mentor",
                        "brief": "Gives feedback",
                        "objectives": ["Be kind"],
                        "style": "calm",
                    },
                    {"name": "Learner", "brief": "Practises the handover"},
                ],
            },
        )
        assert custom.status_code == 201
        custom_body = custom.json()
        assert [role["name"] for role in custom_body["roles"]] == ["Mentor", "Learner"]
        assert custom_body["role_cards"][1]["system_prompt"].endswith(
            "never claim to be a real person."
        )
        assert (
            client.post(
                "/api/roleplay/sessions",
                json={
                    "scenario": "buying-committee",
                    "custom_roles": [{"name": "Solo", "brief": "x"}],
                },
            ).status_code
            == 422
        )
        assert client.post("/api/roleplay/sessions", json={"scenario": "nope"}).status_code == 422
        listed = client.get("/api/roleplay/sessions").json()["sessions"]
        assert len(listed) == 2
        assert client.get(f"/api/roleplay/sessions/{session_id}").status_code == 200
        assert client.get("/api/roleplay/sessions/missing").status_code == 404
        assert client.delete(f"/api/roleplay/sessions/{session_id}").status_code == 204
        assert client.get(f"/api/roleplay/sessions/{session_id}").status_code == 404
        assert len(client.get("/api/audit?event=roleplay_turn").json()) == 2
        assert len(client.get("/api/audit?event=roleplay_session").json()) == 2


def test_tabletop_campaign_dice_inventory_notes(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        npcs = client.get("/api/tabletop/npcs").json()
        assert {"innkeeper", "guard-captain", "village-elder", "merchant", "rival-adventurer"} == {
            item["id"] for item in npcs["npcs"]
        }
        assert "no per-line cloud" in npcs["rules"]

        created = client.post(
            "/api/tabletop/campaigns",
            json={"name": "Shadows over Elmwood", "npcs": ["innkeeper", "guard-captain"]},
        )
        assert created.status_code == 201
        campaign = created.json()
        cid = campaign["id"]
        assert [npc["id"] for npc in campaign["npcs"]] == ["innkeeper", "guard-captain"]
        assert "no per-line cloud calls" in campaign["rules"]
        assert campaign["inventory"] == [] and campaign["notes"] == [] and campaign["log"] == []

        assert (
            client.post(
                "/api/tabletop/campaigns", json={"name": "Bad", "npcs": ["dragon"]}
            ).status_code
            == 422
        )
        assert client.post("/api/tabletop/campaigns", json={"name": "   "}).status_code == 422

        d20 = client.post(
            f"/api/tabletop/campaigns/{cid}/roll", json={"notation": "d20", "label": "Stealth"}
        ).json()
        assert d20["notation"] == "d20" and d20["rolls"] and len(d20["rolls"]) == 1
        assert 1 <= d20["total"] <= 20 and d20["label"] == "Stealth"
        bonus = client.post(
            f"/api/tabletop/campaigns/{cid}/roll", json={"notation": "2d6+3"}
        ).json()
        assert len(bonus["rolls"]) == 2 and 5 <= bonus["total"] <= 15 and bonus["modifier"] == 3
        keep = client.post(
            f"/api/tabletop/campaigns/{cid}/roll", json={"notation": "4d6kh3"}
        ).json()
        assert len(keep["rolls"]) == 4 and len(keep["kept"]) == 3
        assert keep["total"] == sum(keep["kept"])
        low = client.post(
            f"/api/tabletop/campaigns/{cid}/roll", json={"notation": "2d20kl1"}
        ).json()
        assert len(low["kept"]) == 1 and low["kept"][0] == min(low["rolls"])
        for bad in ("abc", "d1", "100d6", "2d6+", "4d6kh5"):
            assert (
                client.post(
                    f"/api/tabletop/campaigns/{cid}/roll", json={"notation": bad}
                ).status_code
                == 422
            )
        assert (
            client.post(
                "/api/tabletop/campaigns/missing/roll", json={"notation": "d20"}
            ).status_code
            == 404
        )

        inv_url = f"/api/tabletop/campaigns/{cid}/inventory"
        add = client.post(
            inv_url, json={"action": "add", "item": "Rope", "quantity": 2, "note": "50 ft"}
        ).json()
        assert add["inventory"] == [{"item": "Rope", "quantity": 2, "note": "50 ft"}]
        add_again = client.post(
            inv_url, json={"action": "add", "item": "rope", "quantity": 1}
        ).json()
        assert add_again["inventory"][0]["quantity"] == 3
        removed = client.post(
            inv_url, json={"action": "remove", "item": "Rope", "quantity": 2}
        ).json()
        assert removed["inventory"][0]["quantity"] == 1
        assert (
            client.post(
                inv_url, json={"action": "remove", "item": "Rope", "quantity": 5}
            ).status_code
            == 422
        )
        assert client.post(inv_url, json={"action": "drop", "item": "Rope"}).status_code == 422
        cleared = client.post(
            inv_url, json={"action": "remove", "item": "Rope", "quantity": 1}
        ).json()
        assert cleared["inventory"] == []

        note = client.post(
            f"/api/tabletop/campaigns/{cid}/notes",
            json={"title": "Session 1", "text": "The party met Mara and heard about the old mill."},
        )
        assert note.status_code == 201
        assert note.json()["title"] == "Session 1" and "old mill" in note.json()["text"]
        assert (
            client.post(f"/api/tabletop/campaigns/{cid}/notes", json={"text": " "}).status_code
            == 422
        )

        turn = client.post(
            f"/api/tabletop/campaigns/{cid}/turn",
            json={"action": "Ask the innkeeper about the old mill", "npc_id": "innkeeper"},
        )
        assert turn.status_code == 201
        entry = turn.json()
        assert entry["type"] == "gm"
        assert entry["npc_name"] == "Mara the Innkeeper"
        assert entry["source"] == "demo"
        assert "Ask the innkeeper about the old mill" in entry["text"]
        assert (
            client.post(f"/api/tabletop/campaigns/{cid}/turn", json={"action": "   "}).status_code
            == 422
        )
        assert (
            client.post(
                "/api/tabletop/campaigns/missing/turn", json={"action": "Look around"}
            ).status_code
            == 404
        )
        stored = client.get(f"/api/tabletop/campaigns/{cid}").json()
        assert len(stored["notes"]) == 1 and len(stored["log"]) >= 9
        assert [item["type"] for item in stored["log"]] == ["roll"] * 4 + ["inventory"] * 4 + [
            "note",
            "gm",
        ]
        assert len(client.get("/api/tabletop/campaigns").json()["campaigns"]) == 1
        renamed_campaign = client.put(
            f"/api/tabletop/campaigns/{cid}", json={"name": "The Lantern Road (night)"}
        )
        assert renamed_campaign.status_code == 200
        assert renamed_campaign.json()["name"] == "The Lantern Road (night)"
        assert renamed_campaign.json()["npcs"] == stored["npcs"]
        assert (
            client.put(f"/api/tabletop/campaigns/{cid}", json={"name": "   "}).status_code == 422
        )
        assert (
            client.put("/api/tabletop/campaigns/missing", json={"name": "X"}).status_code == 404
        )
        pdf = client.get(f"/api/tabletop/campaigns/{cid}/export?format=pdf")
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert "attachment" in pdf.headers["content-disposition"]
        assert pdf.content.startswith(b"%PDF")
        assert len(pdf.content) > 2000
        json_export = client.get(f"/api/tabletop/campaigns/{cid}/export?format=json")
        assert json_export.status_code == 200
        assert json_export.headers["content-type"].startswith("application/json")
        assert "attachment" in json_export.headers["content-disposition"]
        json_body = json_export.json()
        assert json_body["id"] == cid
        assert json_body["name"] == "The Lantern Road (night)"
        assert len(json_body["npcs"]) >= 1
        assert client.get(f"/api/tabletop/campaigns/{cid}/export?format=html").status_code == 422
        assert client.get("/api/tabletop/campaigns/missing/export?format=pdf").status_code == 404
        note_id = note.json()["id"]
        assert (
            client.delete(f"/api/tabletop/campaigns/{cid}/notes/{note_id}").status_code == 204
        )
        assert client.get(f"/api/tabletop/campaigns/{cid}").json()["notes"] == []
        assert (
            client.delete(f"/api/tabletop/campaigns/{cid}/notes/{note_id}").status_code == 404
        )
        assert client.get("/api/tabletop/campaigns/missing").status_code == 404
        assert client.delete(f"/api/tabletop/campaigns/{cid}").status_code == 204
        assert client.get(f"/api/tabletop/campaigns/{cid}").status_code == 404
        rolls = client.get("/api/audit?event=tabletop_roll").json()
        assert rolls and rolls[0]["cloud_calls"] == 0


def test_parent_voice_storybook_narration_and_exports(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    app = create_app(settings, voice=FakeVoice())  # type: ignore[arg-type]
    with TestClient(app) as client:
        assert client.get("/api/storybook/settings").json() == {
            "banned_words": [],
            "banned_values": [],
        }
        updated = client.put(
            "/api/storybook/settings",
            json={"banned_words": ["Monster"], "banned_values": ["Violence"]},
        ).json()
        assert updated == {"banned_words": ["monster"], "banned_values": ["violence"]}
        assert client.get("/api/storybook/voices").json()["available"] is False

        sample = _wav_bytes(0.5)
        assert (
            client.post(
                "/api/storybook/voices",
                files={"audio": ("parent.wav", sample, "audio/wav")},
                data={"consent": "false", "attestation": PARENT_CONSENT_PROMPT},
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/storybook/voices",
                files={"audio": ("parent.wav", sample, "audio/wav")},
                data={"consent": "true", "attestation": "yes"},
            ).status_code
            == 403
        )
        voice = client.post(
            "/api/storybook/voices",
            files={"audio": ("parent.wav", sample, "audio/wav")},
            data={"consent": "true", "attestation": PARENT_CONSENT_PROMPT},
        )
        assert voice.status_code == 201
        voice_body = voice.json()
        assert voice_body["available"] is True and voice_body["consent"] is True
        assert voice_body["voice_id"] == "parent-1" and voice_body["bytes"] == len(sample)

        story_resp = client.post(
            "/api/storybook/stories",
            json={"theme": "bedtime", "child_name": "Mia", "lesson": "small steps count"},
        )
        assert story_resp.status_code == 201
        story = story_resp.json()
        story_id = story["id"]
        assert story["title"] == "Mia and the Bedtime Story"
        assert len(story["lines"]) == 5
        assert story["lines"][0].startswith("Once upon a time, Mia")
        assert "small steps count" in story["lines"][-1]
        assert story["illustration"]["cloned_child_face"] is False
        assert story["narration"] is None

        assert (
            client.post(
                "/api/storybook/stories",
                json={"theme": "bedtime", "child_name": "Mia", "lesson": "a friendly monster"},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/storybook/stories",
                json={"theme": "bedtime", "child_name": "M1a"},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/storybook/stories",
                json={"theme": "horror", "child_name": "Mia"},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/storybook/stories",
                json={"theme": "bedtime", "child_name": "Mia", "lesson": "violence is fun"},
            ).status_code
            == 422
        )

        narration_resp = client.post(
            f"/api/storybook/stories/{story_id}/narrate", json={"language": "en"}
        )
        assert narration_resp.status_code == 200
        narration = narration_resp.json()
        assert narration["duration_ms"] == 2500
        assert len(narration["lines"]) == 5
        cursor = 0
        for line in narration["lines"]:
            assert line["start_ms"] == cursor and line["end_ms"] == cursor + 500
            assert line["words"] and line["words"][0]["start_ms"] == line["start_ms"]
            assert line["words"][-1]["end_ms"] == line["end_ms"]
            cursor = line["end_ms"]
        fake = app.state.voice
        assert len(fake.calls) == 5
        assert all(call["reference"] == "parent-voice.wav" for call in fake.calls)
        assert narration["label"].startswith("AI-generated narration")
        audio = client.get(narration["audio_url"])
        assert audio.status_code == 200 and audio.content.startswith(b"RIFF")
        assert audio.headers["x-avatar-narration"] == "parent-consented-local-voice"
        assert (
            client.get(f"/api/storybook/stories/{story_id}").json()["narration"]["id"]
            == narration["id"]
        )

        illustration = client.get(f"/api/storybook/stories/{story_id}/illustration")
        assert illustration.status_code == 200 and illustration.content.startswith(b"\x89PNG")

        html_export = client.get(
            f"/api/storybook/stories/{story_id}/export", params={"format": "html"}
        )
        assert html_export.status_code == 200
        html_text = html_export.content.decode("utf-8")
        assert "class='w'" in html_text and "data-start='0'" in html_text
        assert "data:audio/wav;base64," in html_text
        assert "never a cloned child face" in html_text
        pdf_export = client.get(
            f"/api/storybook/stories/{story_id}/export", params={"format": "pdf"}
        )
        assert pdf_export.status_code == 200 and pdf_export.content.startswith(b"%PDF")
        zip_export = client.get(
            f"/api/storybook/stories/{story_id}/export", params={"format": "zip"}
        )
        assert zip_export.status_code == 200
        with zipfile.ZipFile(io.BytesIO(zip_export.content)) as archive:
            names = set(archive.namelist())
            assert {
                "manifest.json",
                "story.html",
                "story.pdf",
                "story.json",
                "illustration.png",
                "audio.wav",
            } <= names
            manifest = json.loads(archive.read("manifest.json"))
            assert manifest["parent_voice_consent"] is True
            assert manifest["cloned_child_face"] is False
        assert (
            client.get(
                f"/api/storybook/stories/{story_id}/export", params={"format": "exe"}
            ).status_code
            == 422
        )
        assert client.get("/api/storybook/stories/missing/export").status_code == 404
        assert client.post("/api/storybook/stories/missing/narrate", json={}).status_code == 404

        # A short sample is rejected, and deleting the consent sample revokes narration.
        short = client.post(
            "/api/storybook/voices",
            files={"audio": ("parent.wav", b"tiny", "audio/wav")},
            data={"consent": "true", "attestation": PARENT_CONSENT_PROMPT},
        )
        assert short.status_code == 422
        assert client.delete("/api/storybook/voices/parent-1").status_code == 204
        assert client.get("/api/storybook/voices").json()["available"] is False
        assert client.delete("/api/storybook/voices/parent-1").status_code == 404
        assert client.post(f"/api/storybook/stories/{story_id}/narrate", json={}).status_code == 403
        assert len(client.get("/api/storybook/stories").json()["stories"]) == 1
        assert client.get("/api/audit?event=storybook_narration").json()[0]["duration_ms"] == 2500
        app.state.voice = FakeVoice(fail=True)  # type: ignore[assignment]
        client.post(
            "/api/storybook/voices",
            files={"audio": ("parent.wav", sample, "audio/wav")},
            data={"consent": "true", "attestation": PARENT_CONSENT_PROMPT},
        )
        assert client.post(f"/api/storybook/stories/{story_id}/narrate", json={}).status_code == 503
