"""FastAPI application for the Avatar GPU worker."""

from __future__ import annotations

import tempfile
import threading
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile, status
from fastapi.responses import Response

from avatar_worker import __version__
from avatar_worker.config import WorkerSettings
from avatar_worker.schemas import TranscriptResponse, VoicesResponse, WorkerHealth
from avatar_worker.service import WorkerError, WorkerService

ALLOWED_AUDIO_TYPES = {
    "audio/webm",
    "audio/wav",
    "audio/x-wav",
    "audio/wave",
    "audio/mpeg",
    "audio/mp3",
    "audio/ogg",
    "audio/mp4",
    "audio/aac",
    "audio/flac",
    "video/webm",
}


def create_app(
    settings: WorkerSettings | None = None,
    service: WorkerService | None = None,
) -> FastAPI:
    settings = settings or WorkerSettings()
    service = service or WorkerService(settings)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        if settings.preload:
            thread = threading.Thread(
                target=service.warmup, name="avatar-worker-warmup", daemon=True
            )
            thread.start()
        yield

    app = FastAPI(
        title="Avatar Worker",
        version=__version__,
        description="Speech recognition, synthesis and lip-sync for Avatar.",
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.service = service

    def verify_token(x_avatar_token: str | None = Header(default=None)) -> None:
        if settings.token and x_avatar_token != settings.token:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid worker token",
            )

    def get_service() -> WorkerService:
        return service

    @app.get("/health", response_model=WorkerHealth)
    def health(
        svc: WorkerService = Depends(get_service),
        _: None = Depends(verify_token),
    ) -> WorkerHealth:
        return svc.health()

    @app.get("/v1/voices", response_model=VoicesResponse, dependencies=[Depends(verify_token)])
    def voices(svc: WorkerService = Depends(get_service)) -> VoicesResponse:
        return svc.voices()

    @app.post("/v1/tts", dependencies=[Depends(verify_token)])
    async def tts(
        text: str = Form(...),
        language: str = Form(default="en"),
        voice_id: str = Form(default="default"),
        reference_audio: UploadFile | None = File(default=None),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        cleaned = text.strip()
        if not cleaned:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Text cannot be empty"
            )
        if len(cleaned) > settings.max_tts_chars:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Text is longer than {settings.max_tts_chars} characters",
            )
        temp_path: Path | None = None
        try:
            if reference_audio is not None and reference_audio.filename:
                data = await reference_audio.read(settings.max_audio_bytes + 1)
                if len(data) > settings.max_audio_bytes:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail="Reference audio is too large",
                    )
                suffix = Path(reference_audio.filename).suffix[:10] or ".wav"
                with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as handle:
                    handle.write(data)
                    temp_path = Path(handle.name)
            audio = svc.synthesize(
                cleaned,
                language.lstrip("/").lower() or "en",
                voice_id,
                temp_path,
            )
        except WorkerError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
            ) from exc
        except HTTPException:
            raise
        finally:
            if temp_path is not None:
                temp_path.unlink(missing_ok=True)
        return Response(content=audio, media_type="audio/wav")

    @app.post("/v1/stt", response_model=TranscriptResponse, dependencies=[Depends(verify_token)])
    async def stt(
        audio: UploadFile = File(...),
        svc: WorkerService = Depends(get_service),
    ) -> TranscriptResponse:
        content_type = (audio.content_type or "").split(";")[0].strip().lower()
        if content_type and content_type not in ALLOWED_AUDIO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Unsupported audio type",
            )
        data = await audio.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Audio upload is too large",
            )
        if not data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Audio upload is empty"
            )
        suffix = Path(audio.filename or "audio.webm").suffix[:10] or ".webm"
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as handle:
            handle.write(data)
            temp_path = Path(handle.name)
        try:
            result = svc.transcribe(temp_path)
        except WorkerError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
            ) from exc
        finally:
            temp_path.unlink(missing_ok=True)
        return TranscriptResponse(
            text=result.text,
            language=result.language,
            duration_seconds=result.duration_seconds,
        )

    return app


app = create_app()
