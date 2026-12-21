from __future__ import annotations

import io
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

from avatar.app import create_app
from avatar.config import Settings


def _settings(tmp_path: Path) -> Settings:
    return Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]


def _png() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (8, 8), (200, 180, 100)).save(buffer, format="PNG")
    return buffer.getvalue()


def test_kitchen_suggests_local_meals_and_respects_constraints(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        info = client.get("/api/kitchen/info")
        assert info.status_code == 200
        body = info.json()
        assert body["local_only"] is True
        assert body["recipe_count"] >= 10
        assert "not a chef" in body["note"].lower()

        response = client.post(
            "/api/kitchen/suggest",
            data={"ingredients": "eggs, rice, onion, cheese", "dislikes": "onion", "max_minutes": "20", "servings": "2"},
        )
        assert response.status_code == 200, response.text
        result = response.json()
        assert result["local_only"] is True
        assert "egg" in result["ingredients"]
        assert "onion" in result["dislikes"]
        assert 1 <= len(result["recipes"]) <= 3
        assert all(recipe["minutes"] <= 20 for recipe in result["recipes"])
        assert all("onion" not in recipe["title"].lower() for recipe in result["recipes"])
        assert all("onion" not in " ".join(recipe["used_ingredients"]) for recipe in result["recipes"])

        with_photo = client.post(
            "/api/kitchen/suggest",
            data={"ingredients": "potato, eggs"},
            files={"photo": ("fridge.png", _png(), "image/png")},
        )
        assert with_photo.status_code == 200, with_photo.text
        assert "local vision worker" in with_photo.json()["photo_note"].lower()

        empty = client.post("/api/kitchen/suggest", data={"ingredients": " "})
        assert empty.status_code == 422
