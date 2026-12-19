from __future__ import annotations

import io
import json
import zipfile
from datetime import timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select

from avatar.config import Settings
from avatar.models import Conversation, ConversationSummary, Message


def _conversation_with_messages(client: TestClient) -> tuple[str, str]:
    persona = client.get("/api/personas").json()[0]
    conversation = client.post("/api/conversations", json={"persona_id": persona["id"]}).json()
    client.post(
        f"/api/conversations/{conversation['id']}/messages", json={"content": "Hi there, coach"}
    )
    return str(conversation["id"]), str(persona["name"])


def test_conversation_export_markdown_text_and_json(client: TestClient) -> None:
    conversation_id, persona_name = _conversation_with_messages(client)

    markdown = client.get(f"/api/conversations/{conversation_id}/export?format=md")
    assert markdown.status_code == 200
    assert markdown.headers["content-type"].startswith("text/markdown")
    assert "attachment" in markdown.headers["content-disposition"]
    assert "# Hi there, coach" in markdown.text
    assert f"**Persona:** {persona_name}" in markdown.text
    assert "AI-generated content" in markdown.text
    assert "Hi there, coach" in markdown.text

    text = client.get(f"/api/conversations/{conversation_id}/export?format=txt")
    assert text.status_code == 200
    assert text.headers["content-type"].startswith("text/plain")
    assert "You:" in text.text and f"{persona_name}:" in text.text

    data = client.get(f"/api/conversations/{conversation_id}/export?format=json")
    assert data.status_code == 200
    body = json.loads(data.text)
    assert body["title"] == "Hi there, coach"
    assert body["persona"]["name"] == persona_name
    assert body["label"] == "AI-generated content"
    assert [m["role"] for m in body["messages"]] == ["user", "assistant"]

    bad = client.get(f"/api/conversations/{conversation_id}/export?format=pdf")
    assert bad.status_code == 422
    missing = client.get("/api/conversations/missing/export")
    assert missing.status_code == 404


def test_conversation_export_subtitles_and_zip_pack(client: TestClient, settings: Settings) -> None:
    conversation_id, persona_name = _conversation_with_messages(client)
    factory = client.app.state.session_factory
    media = settings.media_root
    audio_file = media / "recordings" / "reply.wav"
    video_file = media / "recordings" / "reply.mp4"
    audio_file.parent.mkdir(parents=True, exist_ok=True)
    audio_file.write_bytes(b"RIFF-fake-wav")
    video_file.write_bytes(b"\x00\x00\x00\x18ftypmp42")
    outside = settings.home / "outside.txt"
    outside.write_text("do not export", encoding="utf-8")

    with factory() as session:
        conversation = session.get(Conversation, conversation_id)
        assert conversation is not None
        messages = list(
            session.scalars(
                select(Message)
                .where(Message.conversation_id == conversation_id)
                .order_by(Message.created_at)
            )
        )
        user_message = next(m for m in messages if m.role == "user")
        assistant_message = next(m for m in messages if m.role == "assistant")
        base = user_message.created_at.replace(tzinfo=None)
        user_message.created_at = base
        assistant_message.created_at = base + timedelta(seconds=3)
        assistant_message.emotion = "happy"
        assistant_message.gesture = "nod"
        assistant_message.audio_path = "recordings/reply.wav"
        assistant_message.video_path = "recordings/reply.mp4"
        extra = Message(
            conversation_id=conversation_id,
            role="assistant",
            content="Earlier reply.",
        )
        session.add(extra)
        session.flush()
        extra.created_at = base + timedelta(seconds=12)
        extra.audio_path = "../outside.txt"
        session.add(
            ConversationSummary(
                conversation_id=conversation_id,
                summary="They greeted the coach and got a warm reply.",
                message_count=2,
            )
        )
        session.commit()

    markdown = client.get(f"/api/conversations/{conversation_id}/export?format=md")
    assert markdown.status_code == 200
    assert "## Summary" in markdown.text
    assert "and got a warm reply." in markdown.text
    assert "happy / nod" in markdown.text

    text = client.get(f"/api/conversations/{conversation_id}/export?format=txt")
    assert "Summary:" in text.text and "and got a warm reply." in text.text

    data = json.loads(client.get(f"/api/conversations/{conversation_id}/export?format=json").text)
    assert data["summary"] == "They greeted the coach and got a warm reply."
    assert data["messages"][1]["emotion"] == "happy"
    assert data["messages"][1]["gesture"] == "nod"
    assert "created_at" in data and data["persona"]["mode"]

    srt = client.get(f"/api/conversations/{conversation_id}/export?format=srt")
    assert srt.status_code == 200
    assert srt.headers["content-type"].startswith("application/x-subrip")
    assert srt.headers["content-disposition"].endswith('.srt"')
    lines = srt.text.strip().splitlines()
    assert lines[0] == "1"
    assert "-->" in lines[1] and "," in lines[1]
    assert "00:00:00,000 --> " in lines[1]
    assert lines[2] == "You: Hi there, coach"
    assert any(line.startswith("3\r") or line == "3" for line in lines)
    assert f"{persona_name}:" in srt.text

    vtt = client.get(f"/api/conversations/{conversation_id}/export?format=vtt")
    assert vtt.status_code == 200
    assert vtt.headers["content-type"].startswith("text/vtt")
    assert vtt.text.startswith("WEBVTT\n\n")
    assert "00:00:00.000 --> " in vtt.text
    assert "<v You>Hi there, coach" in vtt.text
    assert f"<v {persona_name}>" in vtt.text

    pack = client.get(f"/api/conversations/{conversation_id}/export?format=zip")
    assert pack.status_code == 200
    assert pack.headers["content-type"] == "application/zip"
    assert "attachment" in pack.headers["content-disposition"]
    assert pack.headers["content-disposition"].endswith('.zip"')
    with zipfile.ZipFile(io.BytesIO(pack.content)) as archive:
        names = set(archive.namelist())
        assert {
            "conversation.md",
            "conversation.txt",
            "conversation.json",
            "conversation.srt",
            "conversation.vtt",
            "summary.txt",
            "manifest.json",
            "media/audio-message-2.wav",
            "media/video-message-2.mp4",
        } <= names
        assert not any("outside" in name for name in names)
        assert archive.read("media/audio-message-2.wav") == b"RIFF-fake-wav"
        assert archive.read("summary.txt").decode("utf-8").strip() == (
            "They greeted the coach and got a warm reply."
        )
        manifest = json.loads(archive.read("manifest.json").decode("utf-8"))
        assert manifest["label"] == "AI-generated content"
        assert manifest["app"]["name"] == "Avatar"
        assert manifest["conversation_id"] == conversation_id
        assert manifest["message_count"] == 3
        assert manifest["has_summary"] is True
        assert manifest["files"] == sorted(names - {"manifest.json"})
        kinds = {(entry["path"], entry["kind"]) for entry in manifest["media"]}
        assert kinds == {
            ("media/audio-message-2.wav", "audio"),
            ("media/video-message-2.mp4", "video"),
        }
        for entry in manifest["media"]:
            assert entry["message_id"] and entry["bytes"] > 0
        assert json.loads(archive.read("conversation.json").decode("utf-8"))["title"] == (
            "Hi there, coach"
        )


def test_export_pack_handles_empty_conversation(client: TestClient) -> None:
    persona = client.get("/api/personas").json()[0]
    conversation = client.post("/api/conversations", json={"persona_id": persona["id"]}).json()
    conversation_id = conversation["id"]
    with client.app.state.session_factory() as session:
        row = session.get(Conversation, conversation_id)
        assert row is not None
        row.title = "Empty check."
        session.commit()
    assert client.get(f"/api/conversations/{conversation_id}/export?format=srt").text == ""
    assert client.get(f"/api/conversations/{conversation_id}/export?format=vtt").text == "WEBVTT\n"
    pack = client.get(f"/api/conversations/{conversation_id}/export?format=zip")
    assert pack.status_code == 200
    assert pack.headers["content-disposition"] == 'attachment; filename="Empty-check.zip"'
    with zipfile.ZipFile(io.BytesIO(pack.content)) as archive:
        assert "summary.txt" not in archive.namelist()
        manifest = json.loads(archive.read("manifest.json").decode("utf-8"))
        assert manifest["message_count"] == 0
        assert manifest["has_summary"] is False
        assert manifest["media"] == []
