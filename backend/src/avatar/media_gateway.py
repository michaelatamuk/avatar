"""Optional standalone WebRTC media-gateway process (A1).

FastAPI keeps auth/persona/agent; this process would own the PeerConnection and
pacing. It exposes ``/health`` and ``/offer`` and requires an injected answer
engine; without one it returns an honest 503. Run with:

    python -m avatar.media_gateway
"""

from __future__ import annotations

from typing import Any

if __name__ == "__main__":  # pragma: no cover - manual entry point
    raise SystemExit(
        "Media gateway process contract module. Inject an answer engine "
        "(create_answer) via build_media_gateway_app(engine=...)."
    )


def build_media_gateway_app(*, engine: Any | None = None) -> Any:
    from fastapi import FastAPI, HTTPException, status

    from avatar.config import Settings
    from avatar.services.media_gateway import MediaEngineUnavailable, MediaGateway, gateway_config

    settings = Settings(home=Settings().home, _env_file=None)  # type: ignore[call-arg]
    gateway = MediaGateway(settings, engine=engine)
    app = FastAPI(title="Avatar media gateway", version="0.1.0")
    app.state.gateway = gateway

    @app.get("/health")
    def health() -> dict[str, Any]:
        return {"status": "ok", "engine_available": bool(getattr(engine, "available", False))}

    @app.get("/config")
    def config() -> dict[str, Any]:
        return gateway_config()

    @app.post("/offer")
    def offer(payload: dict[str, Any]) -> dict[str, Any]:
        try:
            return gateway.create_offer(
                offer_sdp=str(payload.get("sdp") or payload.get("offer_sdp") or ""),
                persona_id=str(payload.get("persona_id") or ""),
                conversation_id=str(payload.get("conversation_id") or ""),
                ice_servers=payload.get("ice_servers")
                if isinstance(payload.get("ice_servers"), list)
                else None,
            )
        except MediaEngineUnavailable as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
            ) from exc
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
            ) from exc

    return app
