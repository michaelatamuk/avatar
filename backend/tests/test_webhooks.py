from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.models import BackgroundTask
from avatar.services.llm import ChatMessage
from avatar.services.webhooks import (
    WebhookError,
    validate_webhook_url,
    verify_signature,
    verify_webhook,
)


class FakeReceiver:
    def __init__(
        self,
        responses: list[int | str] | None = None,
    ) -> None:
        self.requests: list[dict[str, Any]] = []
        self.responses = list(responses or [200])

    def handler(self, request: httpx.Request) -> httpx.Response:
        body = request.content
        headers = {key.lower(): value for key, value in request.headers.items()}
        try:
            envelope = json.loads(body.decode("utf-8"))
        except ValueError:
            envelope = {}
        self.requests.append({"headers": headers, "body": body, "envelope": envelope})
        response = self.responses.pop(0) if len(self.responses) > 1 else self.responses[0]
        if response == "connect_error":
            raise httpx.ConnectError("refused", request=request)
        return httpx.Response(int(response), json={"ok": 200 <= int(response) < 300})

    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self.handler)

    def events(self) -> list[str]:
        return [str(item["envelope"].get("type", "")) for item in self.requests]

    def wait_for(self, event_type: str, timeout: float = 3.0) -> dict[str, Any]:
        deadline = time.time() + timeout
        while time.time() < deadline:
            for item in self.requests:
                if item["envelope"].get("type") == event_type:
                    return item
            time.sleep(0.02)
        raise AssertionError(f"No {event_type} webhook received; got {self.events()}")


class ReplyLLM:
    name = "fake"
    model = "fake"
    is_mock = False

    def complete(self, messages: list[ChatMessage]) -> str:
        return "Webhook chat reply."


class FakeVideoVoice:
    def synthesize(self, text: str, **kwargs: object) -> bytes:
        return b"RIFFwav"

    def lipsync(self, *args: object, **kwargs: object) -> bytes:
        return b"\x00\x00\x00\x18ftypmp42video"


def _settings(tmp_path: Path) -> Settings:
    return Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        auto_memory=False,
        webhook_timeout_seconds=2.0,
        _env_file=None,  # type: ignore[call-arg]
    )


def _client(tmp_path: Path, receiver: FakeReceiver) -> TestClient:
    app = create_app(_settings(tmp_path), voice=FakeVideoVoice())  # type: ignore[arg-type]
    app.state.llm = ReplyLLM()
    app.state.webhook_transport = receiver.transport()
    app.state.render_queue.webhook_transport = receiver.transport()
    app.state.task_scheduler.webhook_transport = receiver.transport()
    return TestClient(app)


def _create_endpoint(
    client: TestClient,
    receiver: FakeReceiver,
    *,
    events: list[str] | None = None,
    name: str = "Integration",
    url: str = "https://hooks.example.com/avatar",
) -> dict[str, Any]:
    response = client.post(
        "/api/webhooks",
        json={"name": name, "url": url, "events": events or ["*"]},
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_webhook_url_rules_and_endpoint_crud(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    assert (
        validate_webhook_url("https://hooks.example.com/avatar", settings)
        == "https://hooks.example.com/avatar"
    )
    for url in (
        "ftp://example.com/hook",
        "https://user:pass@example.com/hook",
        "http://127.0.0.1:8080/hook",
        "http://localhost/hook",
        "http://10.0.0.5/hook",
        "http://169.254.169.254/latest",
        "http://metadata.google.internal/",
        "http://service.local/hook",
        "http://[::1]/hook",
    ):
        with pytest.raises(WebhookError):
            validate_webhook_url(url, settings)
    allowlisted = _settings(tmp_path / "allow")
    allowlisted.egress_allowlist = "allowed.example.com"
    with pytest.raises(WebhookError, match="egress allowlist"):
        validate_webhook_url("https://blocked.example.com/hook", allowlisted)
    assert validate_webhook_url("https://allowed.example.com/hook", allowlisted)

    receiver = FakeReceiver()
    with _client(tmp_path, receiver) as client:
        created = _create_endpoint(client, receiver, events=["chat.reply"])
        assert created["secret"].startswith("whsec_")
        assert created["events"] == ["chat.reply"]
        endpoint_id = created["id"]
        listed = client.get("/api/webhooks").json()
        assert len(listed) == 1
        assert "secret" not in listed[0]

        bad_url = client.post("/api/webhooks", json={"name": "Bad", "url": "http://127.0.0.1/hook"})
        assert bad_url.status_code == 400
        bad_event = client.post(
            "/api/webhooks",
            json={"name": "Bad", "url": "https://hooks.example.com/x", "events": ["nope"]},
        )
        assert bad_event.status_code == 422

        updated = client.patch(
            f"/api/webhooks/{endpoint_id}",
            json={"enabled": False, "events": ["*"]},
        )
        assert updated.status_code == 200
        assert updated.json()["enabled"] is False
        assert updated.json()["events"] == ["*"]

        rotated = client.post(f"/api/webhooks/{endpoint_id}/rotate")
        assert rotated.status_code == 200
        assert rotated.json()["secret"] != created["secret"]

        audit = client.get("/api/audit").json()
        events = [entry["event"] for entry in audit]
        assert "webhook_created" in events
        assert "webhook_updated" in events
        assert "webhook_secret_rotated" in events
        assert created["secret"] not in str(audit)

        assert client.delete(f"/api/webhooks/{endpoint_id}").status_code == 204
        assert client.get("/api/webhooks").json() == []
        assert client.delete(f"/api/webhooks/{endpoint_id}").status_code == 404


def test_test_delivery_signature_retry_failures_and_delivery_log(tmp_path: Path) -> None:
    receiver = FakeReceiver([200])
    with _client(tmp_path, receiver) as client:
        endpoint = _create_endpoint(client, receiver)
        endpoint_id = endpoint["id"]
        secret = endpoint["secret"]
        first = client.post(f"/api/webhooks/{endpoint_id}/test")
        assert first.status_code == 200
        delivery = first.json()
        assert delivery["status"] == "delivered"
        assert delivery["status_code"] == 200
        assert delivery["attempts"] == 1
        assert delivery["event"] == "webhook.test"
        assert len(receiver.requests) == 1
        captured = receiver.requests[0]
        headers = captured["headers"]
        assert headers["content-type"].startswith("application/cloudevents+json")
        assert headers["webhook-id"] == delivery["id"]
        assert headers["webhook-timestamp"].isdigit()
        envelope = captured["envelope"]
        assert envelope["specversion"] == "1.0"
        assert envelope["source"] == "avatar"
        assert envelope["type"] == "avatar.webhook.test"
        assert envelope["id"] == delivery["id"]
        assert envelope["data"]["message"] == "Avatar webhook test"
        assert verify_webhook(secret, headers, captured["body"]) is True
        assert verify_webhook("whsec_" + "A" * 43 + "=", headers, captured["body"]) is False
        assert verify_webhook(secret, headers, captured["body"] + b" ") is False
        assert (
            verify_signature(
                secret,
                headers["webhook-id"],
                headers["webhook-timestamp"],
                captured["body"],
                headers["webhook-signature"],
            )
            is True
        )
        stale_headers = dict(headers)
        stale_headers["webhook-timestamp"] = "1"
        assert verify_webhook(secret, stale_headers, captured["body"]) is False

        deliveries = client.get(f"/api/webhooks/{endpoint_id}/deliveries").json()
        assert len(deliveries) == 1 and deliveries[0]["status"] == "delivered"

        # 5xx errors are retried once, then logged with bounded error text.
        failing_receiver = FakeReceiver([500])
        client.app.state.webhook_transport = failing_receiver.transport()  # type: ignore[attr-defined]
        failed = client.post(f"/api/webhooks/{endpoint_id}/test").json()
        assert failed["status"] == "failed"
        assert failed["status_code"] == 500
        assert failed["attempts"] == 2
        assert failed["error"] == "HTTP 500"
        assert len(failing_receiver.requests) == 2
        endpoint_after = client.get("/api/webhooks").json()[0]
        assert endpoint_after["last_status"] == "error"

        # A 5xx followed by 200 succeeds on the second attempt.
        flaky_receiver = FakeReceiver([500, 200])
        client.app.state.webhook_transport = flaky_receiver.transport()  # type: ignore[attr-defined]
        recovered = client.post(f"/api/webhooks/{endpoint_id}/test").json()
        assert recovered["status"] == "delivered"
        assert recovered["attempts"] == 2
        assert recovered["status_code"] == 200
        assert len(flaky_receiver.requests) == 2

        # 4xx responses are not retried.
        rejecting_receiver = FakeReceiver([400])
        client.app.state.webhook_transport = rejecting_receiver.transport()  # type: ignore[attr-defined]
        rejected = client.post(f"/api/webhooks/{endpoint_id}/test").json()
        assert rejected["status"] == "failed"
        assert rejected["attempts"] == 1
        assert rejected["status_code"] == 400
        assert len(rejecting_receiver.requests) == 1

        # Network errors retry once and keep a bounded error label.
        network_receiver = FakeReceiver(["connect_error"])
        client.app.state.webhook_transport = network_receiver.transport()  # type: ignore[attr-defined]
        unreachable = client.post(f"/api/webhooks/{endpoint_id}/test").json()
        assert unreachable["status"] == "failed"
        assert unreachable["status_code"] is None
        assert unreachable["attempts"] == 2
        assert "unreachable" in unreachable["error"].lower()

        all_deliveries = client.get(f"/api/webhooks/{endpoint_id}/deliveries").json()
        assert len(all_deliveries) == 5
        assert {item["status"] for item in all_deliveries} == {"delivered", "failed"}
        audit = client.get("/api/audit").json()
        delivered_events = [
            entry
            for entry in audit
            if entry["event"] == "webhook_delivered" and entry.get("endpoint_id") == endpoint_id
        ]
        assert delivered_events
        assert delivered_events[0]["webhook_event"] == "webhook.test"
        assert "webhook.test" not in json.dumps(delivered_events[0].get("data", ""))


def test_events_dispatch_from_chat_share_render_and_reminders(tmp_path: Path) -> None:
    receiver = FakeReceiver([200])
    with _client(tmp_path, receiver) as client:
        endpoint = _create_endpoint(client, receiver, events=["*"])
        only_share = _create_endpoint(
            client,
            receiver,
            events=["share.viewed"],
            name="Share only",
            url="https://hooks.example.com/share",
        )
        persona_id = next(
            p["id"] for p in client.get("/api/personas").json() if p["name"] == "Nova"
        )

        # chat.reply
        conversation = client.post("/api/conversations", json={"persona_id": persona_id}).json()
        reply = client.post(
            f"/api/conversations/{conversation['id']}/messages",
            json={"content": "Hello webhooks"},
        )
        assert reply.status_code == 200
        chat_item = receiver.wait_for("avatar.chat.reply")
        data = chat_item["envelope"]["data"]
        assert data["conversation_id"] == conversation["id"]
        assert data["persona_id"] == persona_id
        assert data["reply"] == "Webhook chat reply."
        assert verify_webhook(endpoint["secret"], chat_item["headers"], chat_item["body"])

        # share.viewed reaches both wildcard and share-only endpoints
        share = client.post(
            "/api/shares",
            json={"resource_type": "conversation", "resource_id": conversation["id"]},
        ).json()
        assert client.get(f"/api/share/{share['token']}").status_code == 200
        share_item = receiver.wait_for("avatar.share.viewed")
        share_data = share_item["envelope"]["data"]
        assert share_data["resource_type"] == "conversation"
        assert share_data["resource_id"] == conversation["id"]
        assert share_data["views"] == 1
        assert verify_webhook(endpoint["secret"], share_item["headers"], share_item["body"])
        share_only_deliveries = client.get(f"/api/webhooks/{only_share['id']}/deliveries").json()
        # Share-only endpoint eventually gets only share.viewed; poll briefly.
        deadline = time.time() + 2
        while time.time() < deadline:
            share_only_deliveries = client.get(
                f"/api/webhooks/{only_share['id']}/deliveries"
            ).json()
            if share_only_deliveries:
                break
            time.sleep(0.02)
        assert {item["event"] for item in share_only_deliveries} == {"share.viewed"}

        # render.completed
        png = b"\x89PNG\r\n\x1a\n" + b"0" * 16
        assert (
            client.post(
                f"/api/personas/{persona_id}/photo",
                files={"photo": ("face.png", png, "image/png")},
            ).status_code
            == 200
        )
        job = client.post(
            "/api/presenter/jobs",
            json={"persona_id": persona_id, "script": "Webhook render event."},
        ).json()
        deadline = time.time() + 5
        while time.time() < deadline:
            if client.get(f"/api/presenter/jobs/{job['id']}").json()["status"] == "ready":
                break
            time.sleep(0.05)
        render_item = receiver.wait_for("avatar.render.completed")
        render_data = render_item["envelope"]["data"]
        assert render_data["job_id"] == job["id"]
        assert render_data["status"] == "ready"
        assert render_data["error"] == ""
        assert verify_webhook(endpoint["secret"], render_item["headers"], render_item["body"])

        # reminder.due
        due = "2030-01-01T00:00:00+00:00"
        task = client.post(
            "/api/tasks",
            json={"title": "Webhook reminder", "due_at": due, "persona_id": persona_id},
        ).json()
        session_factory = client.app.state.session_factory  # type: ignore[attr-defined]
        from datetime import UTC, datetime, timedelta

        with session_factory() as db:
            row = db.get(BackgroundTask, task["id"])
            assert row is not None
            row.due_at = datetime.now(UTC) - timedelta(seconds=5)
            db.commit()
        client.app.state.task_scheduler.process_due()  # type: ignore[attr-defined]
        reminder_item = receiver.wait_for("avatar.reminder.due")
        reminder_data = reminder_item["envelope"]["data"]
        assert reminder_data["task_id"] == task["id"]
        assert reminder_data["title"] == "Webhook reminder"
        assert verify_webhook(endpoint["secret"], reminder_item["headers"], reminder_item["body"])

        # The share-only endpoint never received chat/render/reminder events.
        share_only_events = {
            item["event"]
            for item in client.get(f"/api/webhooks/{only_share['id']}/deliveries").json()
        }
        assert share_only_events == {"share.viewed"}

        # OpenAPI 3.1 spec is exposed for partners.
        spec = client.get("/api/openapi.json")
        assert spec.status_code == 200
        body = spec.json()
        assert body["openapi"].startswith("3.1")
        assert "/api/webhooks" in body["paths"]
    client.app.state.render_queue.stop()  # type: ignore[attr-defined]
