from __future__ import annotations

import io
import json
import math
import wave
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.services import mix_master as mix_master_service
from avatar.services import vector as vector_service
from avatar.services import wave3 as wave3_service


def _settings(tmp_path: Path, **overrides: object) -> Settings:
    values: dict[str, object] = {
        "home": tmp_path / "home",
        "llm_provider": "mock",
        "_env_file": None,
    }
    values.update(overrides)
    return Settings(**values)  # type: ignore[arg-type]


def _wav_bytes(seconds: float = 0.8, frequency: float = 330.0, amplitude: float = 0.12) -> bytes:
    rate = 16000
    frames = int(rate * seconds)
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(rate)
        samples = [int(max(-1.0, min(1.0, amplitude * math.sin(2 * math.pi * frequency * index / rate))) * 32767) for index in range(frames)]
        handle.writeframes(b"".join(sample.to_bytes(2, "little", signed=True) for sample in samples))
    return buffer.getvalue()


# ---------------------------------------------------------------- Wave 3 capability registry


def test_wave3_info_registry_reports_local_capabilities(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        response = client.get("/api/wave3/info")
        assert response.status_code == 200, response.text
        body = response.json()

    assert body["batch"] == "wave3-batch1"
    assert body["local_only"] is True
    assert body["worker_required"] is False
    assert "no cloud" in body["note"].lower()
    assert body["missing_worker_pattern"]["available"] is False
    assert body["missing_worker_pattern"]["badge"] == "Needs local setup"
    capabilities = {item["id"]: item for item in body["capabilities"]}
    assert set(capabilities) == {
        "diagram",
        "vector",
        "mix_master",
        "sketch",
        "erase",
        "relight",
        "voice_design",
        "sense",
        "express",
        "gaze",
        "duplex",
        "interpreter",
        "avatar3d",
    }
    for capability in capabilities.values():
        assert capability["local_only"] is True
        assert isinstance(capability["worker_required"], bool)
        assert isinstance(capability["available"], bool)
        assert capability["label"]
        assert capability["note"]
        assert capability["missing_worker_note"]
        assert capability["endpoints"]
    assert capabilities["diagram"]["available"] is True
    assert capabilities["diagram"]["worker_required"] is False
    assert capabilities["diagram"]["label"] == "Local diagram"
    assert capabilities["vector"]["available"] is True
    assert capabilities["vector"]["worker_required"] is False
    assert capabilities["vector"]["label"] == "Local vector SVG"
    assert capabilities["mix_master"]["label"] == "Local audio master"
    assert capabilities["mix_master"]["worker_required"] is False
    assert capabilities["mix_master"]["available"] is mix_master_service.ffmpeg_available(settings)
    assert capabilities["sketch"]["worker_required"] is True
    assert capabilities["sketch"]["available"] is False
    assert capabilities["erase"]["worker_required"] is True
    assert capabilities["erase"]["available"] is False


def test_wave3_info_disables_mix_master_honestly_without_ffmpeg(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(mix_master_service, "_ffmpeg", lambda _settings: "")
    body = wave3_service.info(_settings(tmp_path))
    capabilities = {item["id"]: item for item in body["capabilities"]}
    mix = capabilities["mix_master"]
    assert mix["available"] is False
    assert mix["worker_required"] is False
    assert "ffmpeg" in mix["missing_worker_note"].lower()
    assert "not found" in mix["note"].lower() or "disabled" in mix["note"].lower()


# ---------------------------------------------------------------- Diagram


def test_diagram_presets_and_flowchart_render(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        presets = client.get("/api/diagram/presets")
        assert presets.status_code == 200
        preset_body = presets.json()
        assert [item["id"] for item in preset_body["presets"]] == ["calm", "dark", "forest"]
        assert preset_body["default"] == "calm"
        assert preset_body["local_only"] is True
        assert preset_body["worker_required"] is False
        assert preset_body["label"] == "Local diagram"
        assert "no llm" in preset_body["note"].lower()

        payload = {
            "title": "Launch plan <draft>",
            "outline": (
                "Idea -> Research -> Build\nResearch -> Review\nReview -> Build\nBuild -> Launch with a deliberately long wrapped label for the release"
            ),
            "style": "dark",
        }
        first = client.post("/api/diagram/render", json=payload)
        assert first.status_code == 200, first.text
        result = first.json()
        assert result["label"] == "Local diagram"
        assert "no llm" in result["note"].lower()
        assert result["kind"] == "flowchart"
        assert result["style"] == "dark"
        assert result["node_count"] == 5
        assert result["edge_count"] == 5
        labels = {node["label"] for node in result["nodes"]}
        assert {
            "Idea",
            "Research",
            "Build",
            "Review",
            "Launch with a deliberately long wrapped label for the release",
        } <= labels
        for node in result["nodes"]:
            for key in ("id", "label", "kind", "x", "y", "width", "height"):
                assert key in node
            assert node["width"] > 0 and node["height"] > 0
        assert len(result["edges"]) == 5
        assert isinstance(result["svg"], str)
        assert result["svg"].startswith("<svg")
        assert 'viewBox="0 0 ' in result["svg"]
        assert "Launch plan &lt;draft&gt;" in result["svg"]
        assert "<draft>" not in result["svg"]
        assert "#151a23" in result["svg"]
        assert result["svg"].count("<tspan") > result["node_count"]

        second = client.post("/api/diagram/render", json=payload)
        assert second.status_code == 200
        assert second.json() == result

        bad_style = client.post(
            "/api/diagram/render",
            json={"title": "x", "outline": "A -> B", "style": "neon"},
        )
        assert bad_style.status_code == 422
        assert "style must be one of" in bad_style.json()["detail"]


def test_diagram_mindmap_outline_and_exports(tmp_path: Path) -> None:
    outline = "# Research\n- Interview notes\n  - Traveller quotes\n- Market scan\n# Build\n- Diagram renderer\n- Vector badges\n"
    with TestClient(create_app(_settings(tmp_path))) as client:
        rendered = client.post(
            "/api/diagram/render",
            json={"title": "Roadmap", "outline": outline, "style": "forest"},
        )
        assert rendered.status_code == 200, rendered.text
        result = rendered.json()
        assert result["kind"] == "mindmap"
        assert result["label"] == "Local diagram"
        assert result["style_title"] == "Forest"
        labels = [node["label"] for node in result["nodes"]]
        assert labels[0] == "Roadmap"
        assert {"Research", "Interview notes", "Traveller quotes", "Market scan", "Build"} <= set(labels)
        by_label = {node["label"]: node for node in result["nodes"]}
        edges = {(edge["from"], edge["to"]) for edge in result["edges"]}
        assert (by_label["Roadmap"]["id"], by_label["Research"]["id"]) in edges
        assert (by_label["Research"]["id"], by_label["Interview notes"]["id"]) in edges
        assert (by_label["Interview notes"]["id"], by_label["Traveller quotes"]["id"]) in edges
        assert (by_label["Research"]["id"], by_label["Market scan"]["id"]) in edges
        assert (by_label["Roadmap"]["id"], by_label["Build"]["id"]) in edges
        assert "#f2f7ee" in result["svg"]

        html_export = client.post(
            "/api/diagram/export",
            json={"title": "Roadmap", "outline": outline, "style": "forest", "format": "html"},
        )
        assert html_export.status_code == 200
        assert html_export.headers["content-type"].startswith("text/html")
        assert "attachment" in html_export.headers["content-disposition"]
        assert 'filename="diagram.html"' in html_export.headers["content-disposition"]
        assert "<!doctype html>" in html_export.text.lower()
        assert "Roadmap" in html_export.text
        assert "<svg" in html_export.text
        assert "Local diagram" in html_export.text

        json_export = client.post(
            "/api/diagram/export",
            json={"title": "Roadmap", "outline": outline, "style": "forest", "format": "json"},
        )
        assert json_export.status_code == 200
        assert json_export.headers["content-type"].startswith("application/json")
        exported = json.loads(json_export.text)
        assert exported["title"] == "Roadmap"
        assert exported["kind"] == "mindmap"
        assert exported["label"] == "Local diagram"
        assert len(exported["nodes"]) == len(result["nodes"])
        assert exported["edges"] == result["edges"]

        svg_export = client.post(
            "/api/diagram/export",
            json={"title": "Roadmap", "outline": outline, "style": "forest", "format": "svg"},
        )
        assert svg_export.status_code == 200
        assert svg_export.headers["content-type"].startswith("image/svg+xml")
        assert svg_export.text.startswith("<svg")

        bad_format = client.post(
            "/api/diagram/export",
            json={"title": "Roadmap", "outline": outline, "format": "pdf"},
        )
        assert bad_format.status_code == 422
        assert "format must be one of" in bad_format.json()["detail"]


def test_diagram_input_validation_and_limits(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        empty = client.post("/api/diagram/render", json={"title": "x", "outline": "  \n "})
        assert empty.status_code == 422
        assert "empty" in empty.json()["detail"].lower()

        too_long = client.post("/api/diagram/render", json={"title": "x", "outline": "word " * 2000})
        assert too_long.status_code == 422
        assert "too long" in too_long.json()["detail"].lower()

        too_many = client.post(
            "/api/diagram/render",
            json={"title": "x", "outline": "\n".join(f"Node {index}" for index in range(61))},
        )
        assert too_many.status_code == 422
        assert "too many nodes" in too_many.json()["detail"].lower()


# ---------------------------------------------------------------- Vector


def test_vector_icons_and_render_are_deterministic(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info_response = client.get("/api/vector/icons")
        assert info_response.status_code == 200
        info = info_response.json()
        icon_ids = {icon["id"] for icon in info["icons"]}
        assert {
            "leaf",
            "lantern",
            "castle",
            "rocket",
            "star",
            "shield",
            "book",
            "note",
            "wave",
            "mountain",
            "cat",
            "robot",
        } <= icon_ids
        assert [style["id"] for style in info["styles"]] == ["badge", "icon", "spot"]
        assert {"calm", "sunset", "forest", "ocean", "mono"} <= {palette["id"] for palette in info["palettes"]}
        assert info["local_only"] is True
        assert info["worker_required"] is False
        assert info["label"] == "Local vector SVG"
        assert "template svg" in info["note"].lower()
        assert "starvector/llm optional later" in info["note"].lower()

        payload = {
            "prompt": "a cozy lantern for the cover",
            "style": "badge",
            "palette": "sunset",
            "size": 128,
        }
        first = client.post("/api/vector/render", json=payload)
        assert first.status_code == 200, first.text
        result = first.json()
        assert result["icon"] == "lantern"
        assert result["title"] == "Lantern"
        assert result["fallback"] is False
        assert result["label"] == "Local vector SVG"
        assert result["palette"] == "sunset"
        assert result["size"] == 128
        assert "template svg" in result["note"].lower()
        assert "starvector/llm optional later" in result["note"].lower()
        assert result["svg"].startswith("<svg")
        assert 'width="128" height="128"' in result["svg"]
        assert 'viewBox="0 0 120 120"' in result["svg"]
        assert result["svg"].count("<circle") >= 2
        assert "#d95f3b" in result["svg"]

        second = client.post("/api/vector/render", json=payload)
        assert second.status_code == 200
        assert second.json() == result

        flat = client.post(
            "/api/vector/render",
            json={"prompt": "cozy lantern", "style": "icon", "palette": "calm"},
        )
        assert flat.status_code == 200
        assert flat.json()["size"] == 240
        assert flat.json()["svg"] != result["svg"]

        fallback = client.post("/api/vector/render", json={"prompt": "xyzzy plugh placeholder"})
        assert fallback.status_code == 200
        fallback_body = fallback.json()
        assert fallback_body["icon"] == "spark"
        assert fallback_body["fallback"] is True
        assert "template svg" in fallback_body["note"].lower()


@pytest.mark.parametrize(
    ("prompt", "expected"),
    [
        ("a green leaf logo", "leaf"),
        ("paper lantern glow", "lantern"),
        ("old castle on a hill", "castle"),
        ("rocket launch badge", "rocket"),
        ("wish upon a star", "star"),
        ("privacy shield icon", "shield"),
        ("open book emblem", "book"),
        ("music note for a song", "note"),
        ("ocean wave sticker", "wave"),
        ("mountain hike patch", "mountain"),
        ("sleepy cat face", "cat"),
        ("friendly robot avatar", "robot"),
    ],
)
def test_vector_keyword_detection(prompt: str, expected: str) -> None:
    result = vector_service.render_vector(prompt=prompt, style="badge", palette="calm")
    assert result["icon"] == expected
    assert result["fallback"] is False
    assert result["svg"].startswith("<svg")


def test_vector_input_validation(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        assert client.post("/api/vector/render", json={"prompt": "  "}).status_code == 422
        bad_style = client.post("/api/vector/render", json={"prompt": "leaf", "style": "sticker"})
        assert bad_style.status_code == 422
        assert "style must be one of" in bad_style.json()["detail"]
        bad_palette = client.post("/api/vector/render", json={"prompt": "leaf", "palette": "neon"})
        assert bad_palette.status_code == 422
        assert "palette must be one of" in bad_palette.json()["detail"]
        bad_size = client.post("/api/vector/render", json={"prompt": "leaf", "size": 32})
        assert bad_size.status_code == 422
        long_prompt = client.post("/api/vector/render", json={"prompt": "leaf " * 200})
        assert long_prompt.status_code == 422


# ---------------------------------------------------------------- Mix / Master


def test_mix_master_presets_and_validation(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        response = client.get("/api/mix-master/presets")
        assert response.status_code == 200
        body = response.json()
        assert [preset["id"] for preset in body["presets"]] == [
            "clean",
            "loudness",
            "podcast",
            "broadcast",
            "peak",
        ]
        assert "-14 LUFS" in body["presets"][1]["title"]
        assert "-16 LUFS" in body["presets"][2]["title"]
        assert "-23 LUFS" in body["presets"][3]["title"]
        assert body["label"] == "Local audio master"
        assert body["local_only"] is True
        assert body["worker_required"] is False
        assert isinstance(body["ffmpeg_available"], bool)
        assert body["note"]

        bad_preset = client.post(
            "/api/mix-master/clips",
            files={"audio": ("tone.wav", _wav_bytes(), "audio/wav")},
            data={"preset": "radioactive"},
        )
        assert bad_preset.status_code == 422
        assert "preset must be one of" in bad_preset.json()["detail"]

        empty = client.post(
            "/api/mix-master/clips",
            files={"audio": ("empty.wav", b"", "audio/wav")},
            data={"preset": "podcast"},
        )
        assert empty.status_code == 422
        assert "upload audio" in empty.json()["detail"].lower()

        bad_type = client.post(
            "/api/mix-master/clips",
            files={"audio": ("notes.txt", b"hello", "text/plain")},
            data={"preset": "podcast"},
        )
        assert bad_type.status_code == 422
        assert "wav" in bad_type.json()["detail"].lower()

        assert client.get("/api/mix-master/clips/mix-missing").status_code == 404
        assert client.get("/api/mix-master/clips/mix-missing/download").status_code == 404
        assert client.get("/api/mix-master/clips").json() == {"clips": []}


def test_mix_master_honest_422_without_ffmpeg(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(mix_master_service, "_ffmpeg", lambda _settings: "")
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/mix-master/presets").json()
        assert info["ffmpeg_available"] is False
        assert "not found" in info["note"].lower() or "disabled" in info["note"].lower()
        response = client.post(
            "/api/mix-master/clips",
            files={"audio": ("tone.wav", _wav_bytes(), "audio/wav")},
            data={"preset": "podcast"},
        )
        assert response.status_code == 422
        detail = response.json()["detail"].lower()
        assert "ffmpeg" in detail and "not found" in detail
        assert not (tmp_path / "home" / "mix-master").exists()


def test_mix_master_processes_audio_with_local_ffmpeg(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with TestClient(create_app(settings)) as client:
        presets = client.get("/api/mix-master/presets").json()
        response = client.post(
            "/api/mix-master/clips",
            files={"audio": ("tone.wav", _wav_bytes(), "audio/wav")},
            data={"preset": "podcast"},
        )
        if not presets["ffmpeg_available"]:
            assert response.status_code == 422
            assert "ffmpeg" in response.json()["detail"].lower()
            return
        assert response.status_code == 201, response.text
        record = response.json()
        assert record["id"].startswith("mix-")
        assert record["preset"] == "podcast"
        assert record["preset_title"] == "Podcast -16 LUFS"
        assert record["label"] == "Local audio master"
        assert record["format"] == "wav"
        assert record["audio_url"] == f"/api/mix-master/clips/{record['id']}"
        assert record["download_url"] == f"/api/mix-master/clips/{record['id']}/download"
        assert "ffmpeg" in record["note"].lower()
        assert "no cloud" in record["note"].lower()
        assert record["measured"]["input"]["max_volume_db"] is not None
        assert record["measured"]["output"]["max_volume_db"] is not None
        assert record["bytes"] > 44

        audio = client.get(record["audio_url"])
        assert audio.status_code == 200
        assert audio.headers["content-type"].startswith("audio/wav")
        assert audio.content[:4] == b"RIFF"

        download = client.get(record["download_url"])
        assert download.status_code == 200
        assert "attachment" in download.headers["content-disposition"].lower()
        assert download.content[:4] == b"RIFF"
        assert (tmp_path / "home" / "mix-master" / "clips" / f"{record['id']}.wav").is_file()
        listing = client.get("/api/mix-master/clips").json()["clips"]
        assert listing[0]["id"] == record["id"]

        peak_response = client.post(
            "/api/mix-master/clips",
            files={"audio": ("tone.wav", _wav_bytes(), "audio/wav")},
            data={"preset": "peak"},
        )
        assert peak_response.status_code == 201, peak_response.text
        peak = peak_response.json()
        output_peak = peak["measured"]["output"]["max_volume_db"]
        assert output_peak is not None
        assert abs(output_peak - (-1.0)) < 1.5

        bad = client.post(
            "/api/mix-master/clips",
            files={"audio": ("bad.wav", b"this is not audio data", "audio/wav")},
            data={"preset": "podcast"},
        )
        assert bad.status_code == 422
        assert "audio" in bad.json()["detail"].lower()
