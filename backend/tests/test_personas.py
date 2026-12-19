from __future__ import annotations

from fastapi.testclient import TestClient


def test_builtin_presets_are_seeded(client: TestClient) -> None:
    response = client.get("/api/personas")
    assert response.status_code == 200
    personas = response.json()
    names = {p["name"] for p in personas}
    assert names == {"Nova", "Vera", "Atlas", "Lyra"}
    assert all(p["is_preset"] for p in personas)
    assert all(p["photo_url"] is None for p in personas)


def test_persona_crud_roundtrip(client: TestClient) -> None:
    created = client.post(
        "/api/personas",
        json={
            "name": "Kai",
            "tagline": "Calm study buddy",
            "mode": "coach",
            "language": "ru",
            "system_prompt": "You are Kai, a calm study buddy.",
        },
    )
    assert created.status_code == 201
    persona = created.json()
    persona_id = persona["id"]
    assert persona["name"] == "Kai"
    assert persona["mode"] == "coach"
    assert persona["is_preset"] is False

    patched = client.patch(
        f"/api/personas/{persona_id}",
        json={"tagline": "Updated tagline", "mode": "companion"},
    )
    assert patched.status_code == 200
    assert patched.json()["tagline"] == "Updated tagline"
    assert patched.json()["mode"] == "companion"

    fetched = client.get(f"/api/personas/{persona_id}")
    assert fetched.status_code == 200
    assert fetched.json()["name"] == "Kai"

    deleted = client.delete(f"/api/personas/{persona_id}")
    assert deleted.status_code == 204
    assert client.get(f"/api/personas/{persona_id}").status_code == 404


def test_persona_validation_rejects_bad_mode_and_empty_name(client: TestClient) -> None:
    bad_mode = client.post(
        "/api/personas", json={"name": "Bad", "mode": "wizard", "system_prompt": "x"}
    )
    assert bad_mode.status_code == 422
    empty_name = client.post("/api/personas", json={"name": "", "mode": "companion"})
    assert empty_name.status_code == 422


def test_photo_upload_get_and_validation(client: TestClient) -> None:
    persona_id = client.get("/api/personas").json()[0]["id"]
    png_bytes = b"\x89PNG\r\n\x1a\n" + b"0" * 32
    uploaded = client.post(
        f"/api/personas/{persona_id}/photo",
        files={"photo": ("face.png", png_bytes, "image/png")},
    )
    assert uploaded.status_code == 200
    assert uploaded.json()["photo_url"].startswith(f"/api/personas/{persona_id}/photo")
    fetched = client.get(f"/api/personas/{persona_id}/photo")
    assert fetched.status_code == 200
    assert fetched.content == png_bytes

    rejected = client.post(
        f"/api/personas/{persona_id}/photo",
        files={"photo": ("notes.txt", b"not an image", "text/plain")},
    )
    assert rejected.status_code == 400


def test_photo_delete_clears_persona_photo_and_file(client: TestClient) -> None:
    persona_id = client.get("/api/personas").json()[0]["id"]
    png_bytes = b"\x89PNG\r\n\x1a\n" + b"0" * 32
    uploaded = client.post(
        f"/api/personas/{persona_id}/photo",
        files={"photo": ("face.png", png_bytes, "image/png")},
    )
    assert uploaded.status_code == 200
    assert client.get(f"/api/personas/{persona_id}/photo").status_code == 200

    removed = client.delete(f"/api/personas/{persona_id}/photo")
    assert removed.status_code == 200
    assert removed.json()["photo_url"] is None
    assert client.get(f"/api/personas/{persona_id}/photo").status_code == 404
    assert client.get(f"/api/personas/{persona_id}").json()["photo_url"] is None

    # Deleting again is a harmless no-op; unknown personas still 404.
    assert client.delete(f"/api/personas/{persona_id}/photo").status_code == 200
    assert client.delete("/api/personas/missing-persona/photo").status_code == 404


def test_photo_too_large_is_rejected(client: TestClient) -> None:
    client.app.state.settings.max_upload_bytes = 16  # type: ignore[attr-defined]
    persona_id = client.get("/api/personas").json()[0]["id"]
    big = b"\x89PNG\r\n\x1a\n" + b"x" * 64
    rejected = client.post(
        f"/api/personas/{persona_id}/photo",
        files={"photo": ("big.png", big, "image/png")},
    )
    assert rejected.status_code == 400


def test_presets_survive_reopen(tmp_path) -> None:  # type: ignore[no-untyped-def]
    from avatar.app import create_app
    from avatar.config import Settings

    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    create_app(settings)
    second_app = create_app(settings)
    with TestClient(second_app) as second_client:
        assert len(second_client.get("/api/personas").json()) == 4
