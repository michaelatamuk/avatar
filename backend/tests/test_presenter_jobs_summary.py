from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from avatar.app import create_app
from avatar.config import Settings
from avatar.models import RenderJob


def test_presenter_jobs_summary_counts_by_status(tmp_path: Path) -> None:
    settings = Settings(home=tmp_path / "home", llm_provider="mock", _env_file=None)  # type: ignore[call-arg]
    app = create_app(settings)
    with TestClient(app) as client:
        empty = client.get("/api/presenter/jobs/summary")
        assert empty.status_code == 200
        assert empty.json() == {"total": 0, "queued": 0, "rendering": 0, "ready": 0, "failed": 0}
        nova = next(p for p in client.get("/api/personas").json() if p["name"] == "Nova")
        with app.state.session_factory() as session:
            session.add_all(
                [
                    RenderJob(persona_id=nova["id"], title="Q1", status="queued"),
                    RenderJob(persona_id=nova["id"], title="Q2", status="ready"),
                    RenderJob(persona_id=nova["id"], title="Q3", status="ready"),
                    RenderJob(persona_id=nova["id"], title="Q4", status="failed"),
                ]
            )
            session.commit()
        body = client.get("/api/presenter/jobs/summary").json()
        assert body == {"total": 4, "queued": 1, "rendering": 0, "ready": 2, "failed": 1}
