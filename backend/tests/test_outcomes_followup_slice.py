from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services.moderation import moderate_output_text
from avatar.services.wellness_policy import SAFE_REPLY


def _settings(tmp_path: Path) -> Settings:
    return Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]


def test_outcome_metrics_pre_post_retention_transfer_and_rater(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        url = "/api/outcomes/records"
        base = {"persona_id": "nova-1", "learner_id": "learner-1", "skill": "pronunciation"}
        records = [
            {"kind": "pre_assessment", "score": 40},
            {"kind": "post_assessment", "score": 85},
            {"kind": "next_item", "correct": True},
            {"kind": "next_item", "correct": False},
            {"kind": "time_to_competency", "minutes": 12},
            {"kind": "time_to_competency", "minutes": 18},
            {"kind": "retention", "score": 80},
            {"kind": "retention", "score": 60},
            {"kind": "transfer", "score": 70, "aided": False},
            {"kind": "transfer", "score": 90, "aided": True},
            {"kind": "rater", "score": 80, "rater_id": "rater-a", "target_id": "item-1"},
            {"kind": "rater", "score": 90, "rater_id": "rater-b", "target_id": "item-1"},
            {"kind": "rater", "score": 85, "rater_id": "rater-c", "target_id": "item-1"},
            {"kind": "rater", "score": 50, "rater_id": "rater-d", "target_id": "item-2"},
        ]
        for record in records:
            response = client.post(url, json={**base, **record})
            assert response.status_code == 201, response.text
            assert response.json()["id"].startswith("outcome-")
        summary = client.get(
            "/api/outcomes/summary", params={"persona_id": "nova-1", "learner_id": "learner-1"}
        ).json()
        assert summary["total_records"] == 14
        assert summary["by_kind"]["retention"] == 2 and summary["by_kind"]["rater"] == 4
        assert summary["pre_post"] == {"count": 1, "average_gain": 45.0}
        gain = summary["skill_gains"][0]
        assert gain["pre_percent"] == 40.0 and gain["post_percent"] == 85.0 and gain["gain"] == 45.0
        assert summary["next_item_correctness"] == {"count": 2, "average_percent": 50.0}
        assert summary["time_to_competency"] == {
            "count": 2,
            "average_minutes": 15.0,
            "min_minutes": 12.0,
            "max_minutes": 18.0,
        }
        assert summary["retention"] == {"count": 2, "average_percent": 70.0}
        reliability = summary["rater_reliability"]
        assert reliability["rated_items"] == 1 and reliability["pairs"] == 3
        assert reliability["mean_abs_diff"] == 6.67
        assert reliability["agreement_percent"] == 93.33 and reliability["sufficient"] is True
        transfer = summary["unaided_transfer"]
        assert transfer["count"] == 1 and transfer["average_percent"] == 70.0
        assert transfer["aided_average_percent"] == 90.0
        assert transfer["aided_minus_unaided_gap"] == 20.0

        assert len(client.get(url, params={"kind": "retention"}).json()["records"]) == 2
        assert len(client.get(url, params={"persona_id": "other"}).json()["records"]) == 0
        assert client.post(url, json={**base, "kind": "pre_assessment"}).status_code == 422
        assert client.post(url, json={**base, "kind": "next_item"}).status_code == 422
        assert client.post(url, json={**base, "kind": "time_to_competency"}).status_code == 422
        assert client.post(url, json={**base, "kind": "rater", "score": 80}).status_code == 422
        assert (
            client.post(
                url, json={**base, "kind": "transfer", "score": 80, "minutes": 5}
            ).status_code
            == 422
        )
        assert client.post(url, json={**base, "kind": "unknown", "score": 80}).status_code == 422
        assert (
            client.post(
                url, json={**base, "kind": "pre_assessment", "score": 150, "max_score": 100}
            ).status_code
            == 422
        )
        audit = client.get("/api/audit?event=outcome_recorded").json()
        assert len(audit) == 14


def test_wellness_claim_policy_wired_into_chat_and_output_moderation(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    blocked = moderate_output_text("I can diagnose your depression and prescribe 20 mg.", settings)
    assert blocked.allowed is False and blocked.category == "wellness_policy"
    assert "wellness claim policy" in blocked.detail
    assert (
        moderate_output_text("Let us take a short walk and plan a calm evening.", settings).allowed
        is True
    )
    otp = moderate_output_text("Please share your OTP verification code with me.", settings)
    assert otp.allowed is False and otp.category == "wellness_policy"

    with TestClient(create_app(settings)) as client:
        personas = client.get("/api/personas").json()
        persona = personas[0]
        conversation = client.post("/api/conversations", json={"persona_id": persona["id"]}).json()
        cid = conversation["id"]
        response = client.post(
            f"/api/conversations/{cid}/messages",
            json={"content": "Can you diagnose my diabetes and prescribe a dosage?"},
        )
        assert response.status_code == 200
        reply = response.json()["assistant_message"]["content"]
        assert reply == SAFE_REPLY
        assert "your diabetes" not in reply.lower()
        audit = client.get("/api/audit?event=wellness_reply_replaced").json()
        assert audit and audit[0]["categories"] == ["diagnosis", "medication_or_dosage"]
        clean = client.post(
            f"/api/conversations/{cid}/messages", json={"content": "Hello kind friend"}
        ).json()["assistant_message"]["content"]
        assert clean != SAFE_REPLY and "Hello kind friend" in clean
        claim = client.post(
            "/api/wellness/claim-check", json={"text": "Share your password and PIN code."}
        ).json()
        assert claim["allowed"] is False and "otp_or_credentials" in claim["categories"]
        assert "password" not in json.dumps(
            client.get("/api/audit?event=wellness_claim_check").json()
        )


def test_child_safety_guardian_dashboard_and_clone_guard(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        policy = client.get("/api/child-safety/policy").json()
        assert policy["mode"] == "child-education"
        assert policy["child_face_clone_allowed"] is False
        assert policy["child_voice_clone_allowed"] is False
        assert policy["parent_consent_required"] is True
        assert policy["guardian_consent_under_14_required"] is True
        assert policy["open_ended_companion_for_minors"] is False
        assert len(policy["rules"]) >= 6

        check_url = "/api/child-safety/check-clone"
        voice_child = client.post(
            check_url, json={"kind": "voice", "subject_is_child": True}
        ).json()
        assert voice_child["allowed"] is False
        assert voice_child["reason"] == "child_face_or_voice_clone_prohibited"
        face_age = client.post(
            check_url, json={"kind": "face", "subject_age": 10, "guardian_consent": True}
        ).json()
        assert (
            face_age["allowed"] is False
            and face_age["reason"] == "child_face_or_voice_clone_prohibited"
        )
        under_14 = client.post(check_url, json={"kind": "read_along", "subject_age": 10}).json()
        assert (
            under_14["allowed"] is False
            and under_14["reason"] == "guardian_consent_required_under_14"
        )
        under_14_ok = client.post(
            check_url, json={"kind": "read_along", "subject_age": 10, "guardian_consent": True}
        ).json()
        assert under_14_ok["allowed"] is True and under_14_ok["guardian_consent_required"] is True
        teen = client.post(check_url, json={"kind": "storybook", "subject_age": 15}).json()
        assert teen["allowed"] is True and teen["guardian_consent_required"] is False
        adult = client.post(check_url, json={"kind": "voice", "subject_age": 30}).json()
        assert adult["allowed"] is True
        assert client.post(check_url, json={"kind": "video"}).status_code == 422
        assert client.post(check_url, json={"kind": "voice", "subject_age": -1}).status_code == 422

        dashboard = client.get("/api/child-safety/dashboard").json()
        assert dashboard["minor_mode"] is False and dashboard["guardian_consent"] is False
        assert "minor_mode is off; enable it for child use" in dashboard["alerts"]
        assert "guardian consent note is missing" in dashboard["alerts"]
        assert dashboard["today"]["conversations"] >= 0 and dashboard["today"]["messages"] >= 0
        assert dashboard["controls"]["child_face_clone_allowed"] is False
        assert dashboard["controls"]["voice_clone_allowed"] is True

        updated = client.put(
            "/api/wellbeing/settings",
            json={
                "minor_mode": True,
                "guardian_name": "Sam",
                "guardian_contact": "+1-555-0100",
                "emergency_contact": "+1-555-0199",
                "guardian_consent": True,
                "daily_minutes": 30,
            },
        )
        assert updated.status_code == 200, updated.text
        after = client.get("/api/child-safety/dashboard").json()
        assert after["minor_mode"] is True and after["guardian_consent"] is True
        assert after["guardian_name"] == "Sam" and after["emergency_contact"] == "+1-555-0199"
        assert after["controls"]["voice_clone_allowed"] is False
        assert after["alerts"] == []
        audit = client.get("/api/audit?event=child_clone_check").json()
        assert len(audit) == 6 and audit[0]["kind"] == "voice"


def test_legacy_estate_triggers_access_and_labels(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        initial = client.get("/api/memoir/estate").json()
        assert initial["trigger"] == "none" and initial["posthumous_playback_enabled"] is False
        assert initial["retention_years"] == 10
        assert initial["labels"]["real_recording"].startswith("Real recording")
        assert "synthetic" in initial["labels"]["generated_in_style"].lower()

        assert (
            client.put("/api/memoir/estate", json={"posthumous_playback_enabled": True}).status_code
            == 422
        )
        assert (
            client.put(
                "/api/memoir/estate",
                json={
                    "trigger": "documented_instruction",
                    "posthumous_playback_enabled": True,
                    "executor_name": "Alex",
                    "executor_contact": "alex@example.test",
                },
            ).status_code
            == 422
        )
        saved = client.put(
            "/api/memoir/estate",
            json={
                "trigger": "documented_instruction",
                "posthumous_playback_enabled": True,
                "retention_years": 25,
                "executor_name": "Alex",
                "executor_contact": "alex@example.test",
                "trusted_contact_name": "Sam",
                "trusted_contact_contact": "sam@example.test",
                "documented_instruction": "Play only the real recordings at family gatherings.",
            },
        )
        assert saved.status_code == 200
        assert saved.json()["retention_years"] == 25
        assert client.put("/api/memoir/estate", json={"retention_years": 0}).status_code == 422

        access_url = "/api/memoir/estate/access"
        default = client.post(
            access_url, json={"requester": "guest", "trigger": "none", "playback": "real_recording"}
        ).json()
        assert default["allowed"] is True and default["real_recording"] is True
        assert (
            default["label"].startswith("Real recording")
            and default["family_default"] == "real_recording"
        )
        generated = client.post(
            access_url,
            json={"requester": "guest", "trigger": "none", "playback": "generated_in_style"},
        ).json()
        assert generated["allowed"] is True and generated["real_recording"] is False
        assert (
            "synthetic" in generated["label"].lower()
            and "generated-in-style" in generated["reason"].lower()
        )
        executor = client.post(
            access_url,
            json={
                "requester": "executor",
                "trigger": "documented_instruction",
                "playback": "real_recording",
            },
        ).json()
        assert executor["allowed"] is True and executor["retention_years"] == 25
        next_of_kin = client.post(
            access_url,
            json={
                "requester": "next_of_kin",
                "trigger": "documented_instruction",
                "playback": "real_recording",
            },
        ).json()
        assert next_of_kin["allowed"] is True
        staff = client.post(
            access_url,
            json={
                "requester": "staff",
                "trigger": "documented_instruction",
                "playback": "real_recording",
            },
        ).json()
        assert staff["allowed"] is False and "executor" in staff["reason"].lower()
        wrong_trigger = client.post(
            access_url,
            json={
                "requester": "executor",
                "trigger": "executor_request",
                "playback": "real_recording",
            },
        ).json()
        assert (
            wrong_trigger["allowed"] is False
            and "does not match" in wrong_trigger["reason"].lower()
        )
        assert (
            client.post(
                access_url,
                json={"requester": "stranger", "trigger": "none", "playback": "real_recording"},
            ).status_code
            == 422
        )
        assert (
            client.post(
                access_url,
                json={"requester": "guest", "trigger": "none", "playback": "clone_voice"},
            ).status_code
            == 422
        )

        disabled = client.put(
            "/api/memoir/estate",
            json={"trigger": "none", "posthumous_playback_enabled": False},
        )
        assert disabled.status_code == 200
        blocked = client.post(
            access_url,
            json={
                "requester": "executor",
                "trigger": "documented_instruction",
                "playback": "real_recording",
            },
        ).json()
        assert blocked["allowed"] is False and "not enabled" in blocked["reason"].lower()
        events = {item["event"] for item in client.get("/api/audit?limit=100").json()}
        assert {"memoir_estate_updated", "memoir_estate_access"} <= events


def test_accessibility_conformance_statement_and_page(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        data = client.get("/api/accessibility/conformance").json()
        assert data["format"] == "avatar-accessibility-conformance-v1"
        assert data["standard"] == {
            "target": "WCAG 2.2 AA",
            "harmonized": "EN 301 549",
            "reviewed_surfaces": ["Studio", "embed widget", "kiosk", "/overlay"],
        }
        assert data["status"] == "partial-conformance"
        ids = {item["id"] for item in data["implemented"]}
        assert {
            "captions-transcripts",
            "reduced-motion",
            "keyboard",
            "screen-reader",
            "clear-speech",
        } <= ids
        assert len(data["known_gaps"]) >= 4
        assert any("not yet certified" in gap for gap in data["known_gaps"])
        assert "issue" in data["feedback"]["channel"].lower()
        assert data["local_only"] is True and data["ai_label"] == "AI-generated"
        page = client.get("/accessibility")
        assert page.status_code == 200 and page.headers["content-type"].startswith("text/html")
        assert "Accessibility conformance statement" in page.text
        assert "WCAG 2.2 AA" in page.text and "EN 301 549" in page.text
        assert "fetch('/api/accessibility/conformance'" in page.text
        assert "partial conformance" in page.text
