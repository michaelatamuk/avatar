"""SPA fallback tests for app routes served by the built web studio (P1-04)."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings


def _client_with_dist(tmp_path: Path) -> TestClient:
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<!doctype html><div id=\"root\"></div>", encoding="utf-8")
    (dist / "assets" / "app-123.js").write_text("console.log('ok')", encoding="utf-8")
    (dist / "favicon.svg").write_text("<svg/>", encoding="utf-8")
    settings = Settings(
        home=tmp_path / "home",
        llm_provider="mock",
        web_dist=dist,
        _env_file=None,  # type: ignore[call-arg]
    )
    return TestClient(create_app(settings))


def test_app_routes_return_index_and_deep_links_work(tmp_path: Path) -> None:
    with _client_with_dist(tmp_path) as client:
        for path in [
            "/",
            "/studio",
            "/welcome",
            "/practice",
            "/practice/s/abc",
            "/practice/s/abc/review",
            "/present",
            "/present/new",
            "/present/clip-1",
            "/ask",
            "/ask/t/thread-1",
            "/studios",
            "/studios/memoir",
            "/library",
            "/personas/p1/memory",
            "/settings/data-privacy",
            "/labs",
            "/login",
            "/register",
            "/share/tok123",
            "/embed/tok123",
            "/verify",
            "/some-unknown-app-path",
        ]:
            response = client.get(path)
            assert response.status_code == 200, path
            assert '<div id="root"></div>' in response.text, path


def test_static_assets_are_served_and_missing_assets_404(tmp_path: Path) -> None:
    with _client_with_dist(tmp_path) as client:
        asset = client.get("/assets/app-123.js")
        assert asset.status_code == 200
        assert "console.log" in asset.text
        icon = client.get("/favicon.svg")
        assert icon.status_code == 200
        assert client.get("/assets/missing.js").status_code == 404
        assert client.get("/missing.js").status_code == 404
        assert client.get("/api/does-not-exist").status_code == 404


def test_server_rendered_public_pages_keep_priority_over_spa_fallback(tmp_path: Path) -> None:
    with _client_with_dist(tmp_path) as client:
        for path in ["/kiosk", "/overlay", "/puppet", "/traces", "/accessibility"]:
            response = client.get(path)
            assert response.status_code == 200, path
            assert response.text.strip() != '<!doctype html><div id="root"></div>', path
