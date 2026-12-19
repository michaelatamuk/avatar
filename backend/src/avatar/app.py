"""FastAPI application factory."""

from __future__ import annotations

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from avatar import APP_NAME, __version__
from avatar.api import router as api_router
from avatar.config import Settings
from avatar.db import Base, apply_light_migrations, create_db_engine, create_session_factory
from avatar.middleware import AuthMiddleware, EmbedCorsMiddleware, RateLimitMiddleware
from avatar.presets import seed_presets
from avatar.services.accessibility import accessibility_html
from avatar.services.channel_limits import ChannelLimiter
from avatar.services.kiosk import kiosk_html
from avatar.services.llm import build_llm
from avatar.services.media_gateway import MediaGateway
from avatar.services.obs_overlay import overlay_html
from avatar.services.presenter import RenderQueue
from avatar.services.puppet_mode import puppet_html
from avatar.services.realtime_adapter import RealtimeAdapter
from avatar.services.streaming_lipsync import WorkerPool
from avatar.services.swarm_bridge import SwarmBridge
from avatar.services.tasks import TaskScheduler
from avatar.services.turn_spans import traces_html
from avatar.services.vision import VisionClient
from avatar.services.voice import VoiceClient


def create_app(settings: Settings | None = None, voice: VoiceClient | None = None) -> FastAPI:
    """Build an Avatar application instance with its own storage home and provider."""

    settings = settings or Settings()
    settings.home.mkdir(parents=True, exist_ok=True)
    settings.media_root.mkdir(parents=True, exist_ok=True)

    engine = create_db_engine(settings.home)
    session_factory = create_session_factory(engine)
    Base.metadata.create_all(engine)
    apply_light_migrations(engine)
    with session_factory() as session:
        seed_presets(session)
    llm = build_llm(settings)

    app = FastAPI(
        title=APP_NAME,
        version=__version__,
        description="Private, self-hosted embodied AI agents.",
    )
    app.state.settings = settings
    app.state.engine = engine
    app.state.session_factory = session_factory
    app.state.llm = llm
    app.state.realtime_adapter = RealtimeAdapter(settings, llm)
    app.state.media_gateway = MediaGateway(settings, llm=llm)
    app.state.lipsync_pool = WorkerPool(size=1)
    app.state.voice = voice or VoiceClient(settings)
    app.state.render_queue = RenderQueue(session_factory, settings, app.state.voice)
    app.state.swarm = SwarmBridge(settings)
    app.state.vision = VisionClient(settings)
    app.state.channel_limiter = ChannelLimiter()
    app.state.task_scheduler = TaskScheduler(session_factory, settings)
    if app.state.task_scheduler.has_scheduled():
        app.state.task_scheduler.start()

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.add_middleware(AuthMiddleware, settings=settings, session_factory=session_factory)
    app.add_middleware(RateLimitMiddleware, settings=settings)
    app.add_middleware(EmbedCorsMiddleware, session_factory=session_factory)
    app.include_router(api_router, prefix="/api")

    @app.get("/api/openapi.json", include_in_schema=False)
    def api_openapi() -> JSONResponse:
        return JSONResponse(app.openapi())

    @app.get("/overlay", include_in_schema=False)
    @app.get("/overlay/", include_in_schema=False)
    def overlay_page() -> HTMLResponse:
        return HTMLResponse(overlay_html())

    @app.get("/traces", include_in_schema=False)
    @app.get("/traces/", include_in_schema=False)
    def traces_page() -> HTMLResponse:
        return HTMLResponse(traces_html())

    @app.get("/kiosk", include_in_schema=False)
    @app.get("/kiosk/", include_in_schema=False)
    def kiosk_page() -> HTMLResponse:
        return HTMLResponse(kiosk_html())

    @app.get("/docent/{pack_id}", include_in_schema=False)
    @app.get("/docent/{pack_id}/", include_in_schema=False)
    def docent_page(pack_id: str) -> HTMLResponse:
        del pack_id
        return HTMLResponse(kiosk_html())

    @app.get("/puppet", include_in_schema=False)
    @app.get("/puppet/", include_in_schema=False)
    def puppet_page() -> HTMLResponse:
        return HTMLResponse(puppet_html())

    @app.get("/accessibility", include_in_schema=False)
    @app.get("/accessibility/", include_in_schema=False)
    def accessibility_page() -> HTMLResponse:
        return HTMLResponse(accessibility_html())

    if settings.web_dist is not None and settings.web_dist.is_dir():
        web_dist = settings.web_dist.resolve()
        index_file = web_dist / "index.html"
        if index_file.is_file():

            @app.get("/share/{token}", include_in_schema=False)
            @app.get("/embed/{token}", include_in_schema=False)
            def spa_page(token: str) -> FileResponse:
                del token
                return FileResponse(index_file)

            @app.get("/verify", include_in_schema=False)
            @app.get("/verify/", include_in_schema=False)
            def verify_page() -> FileResponse:
                return FileResponse(index_file)

            @app.get("/{full_path:path}", include_in_schema=False)
            def spa_fallback(full_path: str) -> FileResponse:
                candidate = (web_dist / full_path).resolve()
                try:
                    candidate.relative_to(web_dist)
                except ValueError as exc:
                    raise HTTPException(status_code=404, detail="Not found") from exc
                if full_path and candidate.is_file():
                    return FileResponse(candidate)
                first_segment = full_path.split("/", 1)[0]
                last_segment = full_path.rsplit("/", 1)[-1]
                if first_segment in {"api", "assets"} or "." in last_segment:
                    raise HTTPException(status_code=404, detail="Not found")
                return FileResponse(index_file)

        app.mount("/", StaticFiles(directory=str(web_dist), html=True), name="web")
    return app
