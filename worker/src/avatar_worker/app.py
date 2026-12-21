"""FastAPI application for the Avatar GPU worker."""

from __future__ import annotations

import json
import tempfile
import threading
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile, status
from fastapi.responses import Response
from starlette.concurrency import run_in_threadpool

from avatar_worker import __version__
from avatar_worker.config import WorkerSettings
from avatar_worker.schemas import (
    TranscriptResponse,
    VisionResponse,
    VoicesResponse,
    WorkerHealth,
)
from avatar_worker.service import WorkerError, WorkerService

ALLOWED_PHOTO_TYPES = {"image/jpeg", "image/png", "image/webp"}
ALLOWED_VIDEO_TYPES = {"video/mp4", "video/webm", "video/quicktime"}
ALLOWED_EXPRESS_MEDIA_TYPES = ALLOWED_PHOTO_TYPES | ALLOWED_VIDEO_TYPES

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
            thread = threading.Thread(target=service.warmup, name="avatar-worker-warmup", daemon=True)
            thread.start()
        yield

    app = FastAPI(
        title="Avatar Worker",
        version=__version__,
        description="Local speech, lip-sync and image generation worker for Avatar.",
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
        reference_text: str = Form(default=""),
        instruct: str = Form(default=""),
        reference_audio: UploadFile | None = File(default=None),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        cleaned = text.strip()
        if not cleaned:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Text cannot be empty")
        if len(cleaned) > settings.max_tts_chars:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Text is longer than {settings.max_tts_chars} characters",
            )
        cleaned_instruct = " ".join(instruct.split())
        if len(cleaned_instruct) > 240:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Style instruction is longer than 240 characters",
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
                reference_text,
                cleaned_instruct,
            )
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        except HTTPException:
            raise
        finally:
            if temp_path is not None:
                temp_path.unlink(missing_ok=True)
        return Response(content=audio, media_type="audio/wav")

    @app.post("/v1/lipsync", dependencies=[Depends(verify_token)])
    async def lipsync(
        photo: UploadFile = File(...),
        audio: UploadFile = File(...),
        aspect: str = Form(default="original"),
        captions: str = Form(default=""),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        aspect = aspect.strip() or "original"
        if aspect not in {"original", "16:9", "9:16"}:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Unsupported aspect ratio (use original, 16:9 or 9:16)",
            )
        caption_cues: list[str] | None = None
        if captions.strip():
            try:
                parsed_captions = json.loads(captions)
            except ValueError as exc:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Invalid captions payload",
                ) from exc
            if not isinstance(parsed_captions, list) or len(parsed_captions) > 80 or any(not isinstance(item, str) for item in parsed_captions):
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Invalid captions payload",
                )
            cleaned_cues = [" ".join(item.split())[:160] for item in parsed_captions if item.strip()]
            caption_cues = cleaned_cues or None
        photo_type = (photo.content_type or "").split(";")[0].strip().lower()
        audio_type = (audio.content_type or "").split(";")[0].strip().lower()
        if photo_type and photo_type not in ALLOWED_PHOTO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Unsupported photo type",
            )
        if audio_type and audio_type not in ALLOWED_AUDIO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Unsupported audio type",
            )
        photo_data = await photo.read(settings.max_audio_bytes + 1)
        audio_data = await audio.read(settings.max_audio_bytes + 1)
        if len(photo_data) > settings.max_audio_bytes or len(audio_data) > settings.max_audio_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail="Upload is too large",
            )
        if not photo_data or not audio_data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Photo and audio are both required",
            )
        photo_suffix = Path(photo.filename or "photo.png").suffix[:10] or ".png"
        audio_suffix = Path(audio.filename or "audio.wav").suffix[:10] or ".wav"
        with tempfile.NamedTemporaryFile(delete=False, suffix=photo_suffix) as photo_handle:
            photo_handle.write(photo_data)
            photo_path = Path(photo_handle.name)
        with tempfile.NamedTemporaryFile(delete=False, suffix=audio_suffix) as audio_handle:
            audio_handle.write(audio_data)
            audio_path = Path(audio_handle.name)
        try:
            video = svc.lipsync(photo_path, audio_path, aspect, caption_cues)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        finally:
            photo_path.unlink(missing_ok=True)
            audio_path.unlink(missing_ok=True)
        return Response(content=video, media_type="video/mp4")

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
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Audio upload is empty")
        suffix = Path(audio.filename or "audio.webm").suffix[:10] or ".webm"
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as handle:
            handle.write(data)
            temp_path = Path(handle.name)
        try:
            result = svc.transcribe(temp_path)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        finally:
            temp_path.unlink(missing_ok=True)
        return TranscriptResponse(
            text=result.text,
            language=result.language,
            duration_seconds=result.duration_seconds,
        )

    @app.post("/v1/image", dependencies=[Depends(verify_token)])
    async def image(
        prompt: str = Form(...),
        negative_prompt: str = Form(default=""),
        width: int = Form(default=768),
        height: int = Form(default=768),
        steps: int = Form(default=0),
        guidance: float = Form(default=-1.0),
        seed: int | None = Form(default=None),
        strength: float = Form(default=0.55),
        reference: UploadFile | None = File(default=None),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        cleaned = " ".join(prompt.split())
        if not cleaned:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Prompt cannot be empty")
        if len(cleaned) > 1000:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Prompt is longer than 1000 characters",
            )
        side = max(256, min(settings.image_max_side, 1024))
        width = max(256, min(side, (int(width) // 8) * 8))
        height = max(256, min(side, (int(height) // 8) * 8))
        if steps < 0 or steps > 80:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid step count")
        if guidance > 20:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid guidance value")
        if strength < 0 or strength > 1:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid strength value")
        reference_bytes: bytes | None = None
        if reference is not None and reference.filename:
            content_type = (reference.content_type or "").lower()
            if content_type and content_type not in ALLOWED_PHOTO_TYPES:
                raise HTTPException(
                    status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                    detail="Reference photo must be JPEG, PNG or WebP",
                )
            data = await reference.read(settings.max_audio_bytes + 1)
            if len(data) > settings.max_audio_bytes:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail="Reference photo is too large",
                )
            if data:
                reference_bytes = data
        try:
            png = svc.generate_image(
                cleaned,
                negative_prompt=" ".join(negative_prompt.split())[:600],
                width=width,
                height=height,
                steps=steps,
                guidance=guidance if guidance >= 0 else None,
                seed=seed,
                reference_image=reference_bytes,
                strength=strength,
            )
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=png, media_type="image/png")

    @app.post("/v1/image/edit", dependencies=[Depends(verify_token)])
    async def image_edit(
        prompt: str = Form(...),
        strength: float = Form(default=0.6),
        seed: int | None = Form(default=None),
        image: UploadFile = File(...),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        cleaned = " ".join(prompt.split())
        if not cleaned:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Edit instruction cannot be empty",
            )
        if len(cleaned) > 1000:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Edit instruction is longer than 1000 characters",
            )
        if strength < 0.05 or strength > 0.95:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Strength must be between 0.05 and 0.95",
            )
        content_type = (image.content_type or "").lower()
        if content_type and content_type not in ALLOWED_PHOTO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Picture must be JPEG, PNG or WebP",
            )
        data = await image.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Picture is too large",
            )
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Picture is empty")
        try:
            png = svc.edit_image(data, cleaned, strength=strength, seed=seed)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=png, media_type="image/png")

    @app.post("/v1/animate", dependencies=[Depends(verify_token)])
    async def animate(
        prompt: str = Form(...),
        width: int = Form(default=512),
        height: int = Form(default=512),
        frames: int = Form(default=49),
        fps: int = Form(default=12),
        seed: int | None = Form(default=None),
        reference: UploadFile | None = File(default=None),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        cleaned = " ".join(prompt.split())
        if not cleaned:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Prompt cannot be empty")
        if len(cleaned) > 1000:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Prompt is longer than 1000 characters",
            )
        if reference is None or not reference.filename:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Reference photo is required",
            )
        content_type = (reference.content_type or "").lower()
        if content_type and content_type not in ALLOWED_PHOTO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Reference photo must be JPEG, PNG or WebP",
            )
        image_bytes = await reference.read(settings.max_audio_bytes + 1)
        if len(image_bytes) > settings.max_audio_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Reference photo is too large",
            )
        if not image_bytes:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Reference photo is empty")
        side = max(256, min(settings.animate_max_side, 1024))
        width = max(256, min(side, (int(width) // 8) * 8))
        height = max(256, min(side, (int(height) // 8) * 8))
        if frames < 9 or frames > 81:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid frame count")
        if fps < 4 or fps > 30:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid fps value")
        try:
            video = svc.generate_animation(
                image_bytes,
                cleaned,
                width=width,
                height=height,
                num_frames=frames,
                fps=fps,
                seed=seed,
            )
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=video, media_type="video/mp4")

    @app.post(
        "/v1/vision",
        response_model=VisionResponse,
        dependencies=[Depends(verify_token)],
    )
    async def vision(
        question: str = Form(...),
        persona: str = Form(default=""),
        image: UploadFile = File(...),
        svc: WorkerService = Depends(get_service),
    ) -> VisionResponse:
        cleaned = " ".join(question.split())
        if not cleaned:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Question cannot be empty",
            )
        if len(cleaned) > 1000:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Question is longer than 1000 characters",
            )
        cleaned_persona = " ".join(persona.split())
        if len(cleaned_persona) > 600:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Persona is longer than 600 characters",
            )
        content_type = (image.content_type or "").lower()
        if content_type and content_type not in ALLOWED_PHOTO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Picture must be JPEG, PNG or WebP",
            )
        image_bytes = await image.read(settings.max_audio_bytes + 1)
        if len(image_bytes) > settings.max_audio_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Picture is too large",
            )
        if not image_bytes:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Picture is empty")
        try:
            answer = svc.describe_image(image_bytes, cleaned, persona=cleaned_persona)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return VisionResponse(text=answer, model=settings.vision_model)

    @app.post("/v1/sing", dependencies=[Depends(verify_token)])
    async def sing(
        lyrics: str = Form(...),
        prompt: str = Form(default="pop song, clear vocals"),
        duration: int = Form(default=20),
        seed: int | None = Form(default=None),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        cleaned_lyrics = lyrics.strip()
        if not cleaned_lyrics:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Lyrics cannot be empty",
            )
        if len(cleaned_lyrics) > 2000:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Lyrics are longer than 2000 characters",
            )
        cleaned_prompt = " ".join(prompt.split())
        if not cleaned_prompt:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Style prompt cannot be empty",
            )
        if len(cleaned_prompt) > 600:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Style prompt is longer than 600 characters",
            )
        if duration < 5 or duration > settings.sing_max_duration:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid song duration")
        try:
            wav = svc.sing_song(cleaned_lyrics, cleaned_prompt, duration=duration, seed=seed)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=wav, media_type="audio/wav")

    @app.post("/v1/sound", dependencies=[Depends(verify_token)])
    async def sound(
        prompt: str = Form(...),
        duration: int = Form(default=5),
        seed: int | None = Form(default=None),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        cleaned = " ".join(prompt.split())
        if not cleaned:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Prompt cannot be empty")
        if len(cleaned) > 600:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Prompt is longer than 600 characters",
            )
        if duration < 1 or duration > settings.sound_max_duration:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid sound duration")
        try:
            wav = svc.generate_sound(cleaned, duration=duration, seed=seed)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=wav, media_type="audio/wav")

    @app.post("/v1/enhance", dependencies=[Depends(verify_token)])
    async def enhance(
        image: UploadFile = File(...),
        mode: str = Form(default="upscale2"),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        if mode not in {"upscale2", "upscale4", "restore", "colorize"}:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unknown enhance mode")
        content_type = (image.content_type or "").lower()
        if content_type and content_type not in ALLOWED_PHOTO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Picture must be JPEG, PNG or WebP",
            )
        data = await image.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Picture is too large",
            )
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Picture is empty")
        try:
            result = svc.enhance_image(data, mode=mode)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=result, media_type="image/png")

    @app.post("/v1/cutout", dependencies=[Depends(verify_token)])
    async def cutout(
        image: UploadFile = File(...),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        content_type = (image.content_type or "").lower()
        if content_type and content_type not in ALLOWED_PHOTO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Picture must be JPEG, PNG or WebP",
            )
        data = await image.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Picture is too large",
            )
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Picture is empty")
        try:
            result = svc.cutout_image(data)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=result, media_type="image/png")

    @app.post("/v1/clean", dependencies=[Depends(verify_token)])
    async def clean(
        audio: UploadFile = File(...),
        mode: str = Form(default="denoise"),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        if mode not in {"denoise", "vocals", "instrumental"}:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unknown clean mode")
        content_type = (audio.content_type or "").lower()
        if content_type and content_type not in ALLOWED_AUDIO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Audio must be WAV, MP3, M4A, OGG, FLAC or WebM",
            )
        data = await audio.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Audio is too large",
            )
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Audio is empty")
        try:
            result = svc.clean_audio(data, mode=mode)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=result, media_type="audio/wav")

    @app.post("/v1/voice/convert", dependencies=[Depends(verify_token)])
    async def voice_convert(
        audio: UploadFile = File(...),
        reference: UploadFile | None = File(default=None),
        voice_id: str = Form(default="default"),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        content_type = (audio.content_type or "").lower()
        if content_type and content_type not in ALLOWED_AUDIO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Audio must be WAV, MP3, M4A, OGG, FLAC or WebM",
            )
        data = await audio.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Audio is too large",
            )
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Audio is empty")
        reference_data: bytes | None = None
        if reference is not None:
            ref_type = (reference.content_type or "").lower()
            if ref_type and ref_type not in ALLOWED_AUDIO_TYPES:
                raise HTTPException(
                    status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                    detail="Reference audio must be WAV, MP3, M4A, OGG, FLAC or WebM",
                )
            reference_data = await reference.read(settings.max_audio_bytes + 1)
            if len(reference_data) > settings.max_audio_bytes:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail="Reference audio is too large",
                )
            if not reference_data:
                reference_data = None
        cleaned_voice = " ".join(voice_id.split())[:80] or "default"
        try:
            result = svc.convert_voice(data, reference_bytes=reference_data, voice_id=cleaned_voice)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=result, media_type="audio/wav")

    @app.post("/v1/sculpt", dependencies=[Depends(verify_token)])
    async def sculpt(
        image: UploadFile = File(...),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        content_type = (image.content_type or "").lower()
        if content_type and content_type not in ALLOWED_PHOTO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Picture must be JPEG, PNG or WebP",
            )
        data = await image.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Picture is too large",
            )
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Picture is empty")
        try:
            result = svc.sculpt_model(data)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=result, media_type="model/gltf-binary")

    @app.post("/v1/relight", dependencies=[Depends(verify_token)])
    async def relight(
        image: UploadFile = File(...),
        preset: str = Form(default="warm"),
        prompt: str = Form(default=""),
        steps: int = Form(default=0),
        strength: float = Form(default=0.0),
        seed: int = Form(default=42),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        """Local IC-Light SD1.5 relight; honest 503 when the local model is not installed."""
        content_type = (image.content_type or "").split(";")[0].strip().lower()
        if content_type and content_type not in ALLOWED_PHOTO_TYPES:
            raise HTTPException(status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail="Picture must be JPEG, PNG or WebP")
        data = await image.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Picture is too large")
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Picture is empty")
        if not svc.relight_available():
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Neural relight needs local IC-Light checkpoint and SD1.5 base on the worker; no cloud call was made.",
            )
        try:
            result = svc.relight_image(
                data,
                preset=preset,
                prompt=prompt,
                steps=steps,
                strength=strength,
                seed=seed,
            )
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=result, media_type="image/png", headers={"X-Relight-Method": "iclight"})

    @app.post("/v1/gesture", dependencies=[Depends(verify_token)])
    async def gesture(
        photo: UploadFile = File(...),
        audio: UploadFile | None = File(default=None),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        """Optional local gesture clip endpoint; honest 503 unless a gesture engine is installed."""
        content_type = (photo.content_type or "").split(";")[0].strip().lower()
        if content_type and content_type not in ALLOWED_PHOTO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Picture must be JPEG, PNG or WebP",
            )
        data = await photo.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Picture is too large",
            )
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Picture is empty")
        audio_data: bytes | None = None
        audio_suffix = ".wav"
        if audio is not None and audio.filename:
            audio_type = (audio.content_type or "").split(";")[0].strip().lower()
            if audio_type and audio_type not in ALLOWED_AUDIO_TYPES:
                raise HTTPException(
                    status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                    detail="Audio must be WAV, MP3, M4A, OGG, FLAC or WebM",
                )
            audio_data = await audio.read(settings.max_audio_bytes + 1)
            if len(audio_data) > settings.max_audio_bytes:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail="Audio is too large",
                )
            if not audio_data:
                audio_data = None
            else:
                audio_suffix = Path(audio.filename or "audio.wav").suffix[:8].lower() or ".wav"
        if not svc.gesture_available():
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Gesture clip generation needs local gesture worker with an installed "
                    f"gesture engine module ('{settings.gesture_module}' was not found); no "
                    "fake body motion was produced."
                ),
            )
        try:
            result = svc.gesture_animate(data, audio_data, audio_suffix)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=result, media_type="video/mp4")

    @app.post("/v1/erase", dependencies=[Depends(verify_token)])
    async def erase(
        image: UploadFile = File(...),
        mask: UploadFile | None = File(default=None),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        """Optional local inpainting endpoint; honest 503 unless an erase engine is installed."""
        content_type = (image.content_type or "").split(";")[0].strip().lower()
        if content_type and content_type not in ALLOWED_PHOTO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Picture must be JPEG, PNG or WebP",
            )
        data = await image.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Picture is too large",
            )
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Picture is empty")
        mask_data: bytes | None = None
        if mask is not None and mask.filename:
            mask_type = (mask.content_type or "").split(";")[0].strip().lower()
            if mask_type and mask_type not in ALLOWED_PHOTO_TYPES:
                raise HTTPException(
                    status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                    detail="Mask must be JPEG, PNG or WebP",
                )
            mask_data = await mask.read(settings.max_audio_bytes + 1)
            if len(mask_data) > settings.max_audio_bytes:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail="Mask is too large",
                )
            if not mask_data:
                mask_data = None
        if not svc.erase_capable():
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Object removal needs local inpaint/removal worker (LaMa/ProPainter); no "
                    f"fake erase was produced (erase module '{settings.erase_module}' is not installed)."
                ),
            )
        if mask_data is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="A mask image is required: upload a PNG where white marks the area to remove",
            )
        try:
            result = svc.erase_image(data, mask_data)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=result, media_type="image/png")

    @app.post("/v1/erase/video", dependencies=[Depends(verify_token)])
    async def erase_video(
        video: UploadFile = File(...),
        mask: UploadFile | None = File(default=None),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        """Per-frame LaMa inpainting fallback for video with a static mask image."""
        content_type = (video.content_type or "").split(";")[0].strip().lower()
        if content_type and content_type not in ALLOWED_VIDEO_TYPES:
            raise HTTPException(status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail="Video must be MP4, WebM or MOV")
        data = await video.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Video is too large")
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Video is empty")
        mask_data: bytes | None = None
        if mask is not None and mask.filename:
            mask_type = (mask.content_type or "").split(";")[0].strip().lower()
            if mask_type and mask_type not in ALLOWED_PHOTO_TYPES:
                raise HTTPException(status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail="Mask must be JPEG, PNG or WebP")
            mask_data = await mask.read(settings.max_audio_bytes + 1)
            if len(mask_data) > settings.max_audio_bytes:
                raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Mask is too large")
            if not mask_data:
                mask_data = None
        if not svc.erase_capable():
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Object removal needs local inpaint/removal worker (LaMa/ProPainter); no fake erase was produced "
                    f"(erase module '{settings.erase_module}' is not installed)."
                ),
            )
        if mask_data is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="A mask image is required: upload a PNG where white marks the area to remove",
            )
        try:
            result, method = svc.erase_video(data, mask_data)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=result, media_type="video/mp4", headers={"X-Erase-Method": method})

    @app.post("/v1/express", dependencies=[Depends(verify_token)])
    async def express(
        media: UploadFile = File(...),
        audio: UploadFile | None = File(default=None),
        prompt: str = Form(default=""),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        """Local heuristic expression animation (MediaPipe landmarks + OpenCV warp + optional audio envelope)."""
        content_type = (media.content_type or "").split(";")[0].strip().lower()
        if content_type and content_type not in ALLOWED_EXPRESS_MEDIA_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Media must be a JPEG/PNG/WebP image or MP4/WebM/MOV video",
            )
        data = await media.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Media is too large",
            )
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Media is empty")
        audio_data: bytes | None = None
        audio_suffix = ".wav"
        if audio is not None and audio.filename:
            audio_type = (audio.content_type or "").split(";")[0].strip().lower()
            if audio_type and audio_type not in ALLOWED_AUDIO_TYPES:
                raise HTTPException(
                    status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                    detail="Audio must be WAV, MP3, M4A, OGG, FLAC or WebM",
                )
            audio_data = await audio.read(settings.max_audio_bytes + 1)
            if len(audio_data) > settings.max_audio_bytes:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail="Audio is too large",
                )
            if not audio_data:
                audio_data = None
            else:
                audio_suffix = Path(audio.filename or "audio.wav").suffix[:8].lower() or ".wav"
        if not svc.express_available():
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Expression and micro-expression animation needs local expression/EMO-style worker; no fake "
                    f"expression clip was produced (express engine is not available on this worker; module '{settings.express_module}' was not used)."
                ),
            )
        is_video = content_type.startswith("video/") or Path(media.filename or "").suffix.lower() in {".mp4", ".webm", ".mov"}
        try:
            result = svc.express_animate(data, is_video, " ".join(prompt.split())[:300], audio_bytes=audio_data, audio_suffix=audio_suffix)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=result, media_type="video/mp4")

    @app.post("/v1/gaze", dependencies=[Depends(verify_token)])
    async def gaze(
        media: UploadFile = File(...),
        direction: str = Form(default="center"),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        """Local geometric gaze adjustment (MediaPipe iris landmarks + OpenCV local warp)."""
        content_type = (media.content_type or "").split(";")[0].strip().lower()
        if content_type and content_type not in ALLOWED_EXPRESS_MEDIA_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Media must be a JPEG/PNG/WebP image or MP4/WebM/MOV video",
            )
        data = await media.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Media is too large",
            )
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Media is empty")
        cleaned_direction = " ".join(str(direction or "center").split()).lower()[:16] or "center"
        if cleaned_direction not in {"center", "camera", "left", "right", "up", "down"}:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Direction must be one of center, camera, left, right, up, down",
            )
        if not svc.gaze_available():
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Eye-contact/gaze redirection needs local gaze/DeepVOG-style worker; no fake gaze-corrected "
                    f"clip was produced (gaze engine is not available on this worker; module '{settings.gaze_module}' was not used)."
                ),
            )
        is_video = content_type.startswith("video/") or Path(media.filename or "").suffix.lower() in {".mp4", ".webm", ".mov"}
        try:
            result, media_type = svc.adjust_gaze(data, is_video, direction=cleaned_direction)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=result, media_type=media_type)

    @app.post("/v1/omni", dependencies=[Depends(verify_token)])
    async def omni(
        text: str = Form(default=""),
        audio: UploadFile | None = File(default=None),
        system_prompt: str = Form(default=""),
        svc: WorkerService = Depends(get_service),
    ) -> dict[str, Any]:
        """Local turn-based Qwen2.5-Omni reply (text/audio in, text out; not full-duplex streaming)."""
        cleaned = " ".join(str(text or "").split())
        if len(cleaned) > 4000:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Text is too long")
        audio_data = b""
        audio_suffix = ".wav"
        if audio is not None and audio.filename:
            audio_type = (audio.content_type or "").split(";")[0].strip().lower()
            if audio_type and audio_type not in ALLOWED_AUDIO_TYPES:
                raise HTTPException(
                    status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                    detail="Audio must be WAV, MP3, M4A, OGG, FLAC or WebM",
                )
            audio_data = await audio.read(settings.max_audio_bytes + 1)
            if len(audio_data) > settings.max_audio_bytes:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail="Audio is too large",
                )
            if not audio_data:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Audio is empty")
            audio_suffix = Path(audio.filename or "audio.wav").suffix[:8].lower() or ".wav"
        if not cleaned and not audio_data:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Text or audio is required")
        if not svc.omni_available():
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Full-duplex speech-to-speech needs local Omni worker (Qwen2.5-Omni/Qwen3-Omni/MiniCPM-o/Moshi); "
                    f"no fake full-duplex audio was produced (omni module '{settings.omni_module}' is not installed)."
                ),
            )
        try:
            result = svc.omni_respond(
                cleaned,
                audio_bytes=audio_data or None,
                audio_suffix=audio_suffix,
                system_prompt=" ".join(str(system_prompt or "").split())[:300],
            )
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return result

    @app.post("/v1/interpreter", dependencies=[Depends(verify_token)])
    async def interpreter(
        text: str = Form(default=""),
        source_language: str = Form(default=""),
        target_language: str = Form(default=""),
        audio: UploadFile | None = File(default=None),
        svc: WorkerService = Depends(get_service),
    ) -> dict[str, Any]:
        """Local utterance-level translation (SeamlessM4T text or speech, not streaming)."""
        cleaned = " ".join(str(text or "").split())
        if len(cleaned) > 4000:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Text is too long")
        tgt = " ".join(str(target_language or "").split()).lower()
        if not tgt:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Target language is required")
        if len(tgt) > 32 or len(str(source_language or "").strip()) > 32:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Language code is too long")
        audio_data = b""
        if audio is not None and audio.filename:
            audio_type = (audio.content_type or "").split(";")[0].strip().lower()
            if audio_type and audio_type not in ALLOWED_AUDIO_TYPES:
                raise HTTPException(
                    status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                    detail="Audio must be WAV, MP3, M4A, OGG, FLAC or WebM",
                )
            audio_data = await audio.read(settings.max_audio_bytes + 1)
            if len(audio_data) > settings.max_audio_bytes:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail="Audio is too large",
                )
            if not audio_data:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Audio is empty")
        if not cleaned and not audio_data:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Text or audio is required")
        if not svc.interpreter_available():
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Streaming speech-to-speech translation needs local streaming translation worker "
                    "(SeamlessStreaming / quantized Omni); no fake streaming translation was produced "
                    f"(interpreter module '{settings.interpreter_module}' is not installed and no local translator model is available)."
                ),
            )
        try:
            if audio_data:
                audio_name = audio.filename if audio is not None and audio.filename else "audio.wav"
                suffix = Path(audio_name).suffix[:8].lower() or ".wav"
                result = svc.translate_audio(audio_data, tgt, suffix=suffix)
                result["streaming"] = False
                result["mode_note"] = "Utterance-level SeamlessM4T speech translation; not live streaming."
                return result
            result = svc.translate_text(cleaned, tgt, str(source_language or "").strip().lower())
            result["streaming"] = False
            result["mode_note"] = "Utterance-level SeamlessM4T text translation; not live streaming."
            return result
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    @app.post("/v1/avatar3d", dependencies=[Depends(verify_token)])
    async def avatar3d(
        image: UploadFile = File(...),
        prompt: str = Form(default=""),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        """Local 2.5D avatar animation heuristic (portrait head sway + blinks -> MP4)."""
        content_type = (image.content_type or "").split(";")[0].strip().lower()
        if content_type and content_type not in ALLOWED_PHOTO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Portrait must be JPEG, PNG or WebP",
            )
        data = await image.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Portrait is too large",
            )
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Portrait is empty")
        if not svc.avatar3d_available():
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Rigged 3D avatar generation needs local avatar-3d worker (PIFuHD/ECON/TeCH/SMPL-X); "
                    f"no fake 3D avatar was produced (avatar3d module '{settings.avatar3d_module}' is not installed and no animation engine is available)."
                ),
            )
        try:
            result = svc.avatar3d_animate(data, " ".join(str(prompt or "").split())[:300])
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=result, media_type="video/mp4")

    @app.post("/v1/capture/reconstruct", dependencies=[Depends(verify_token)])
    async def capture_reconstruct(
        photos: list[UploadFile] = File(...),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        """Local depth-based 3D point-cloud reconstruction heuristic (Depth Anything V2 + trimesh GLB)."""
        if not photos:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Upload at least one photo")
        if len(photos) > 6:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Upload up to 6 photos")
        payloads: list[bytes] = []
        for index, photo in enumerate(photos):
            content_type = (photo.content_type or "").split(";")[0].strip().lower()
            if content_type and content_type not in ALLOWED_PHOTO_TYPES:
                raise HTTPException(status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail=f"Photo {index + 1} must be JPEG, PNG or WebP")
            data = await photo.read(settings.max_audio_bytes + 1)
            if len(data) > settings.max_audio_bytes:
                raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail=f"Photo {index + 1} is too large")
            if not data:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Photo {index + 1} is empty")
            payloads.append(data)
        try:
            result, point_count, method = svc.reconstruct_capture(payloads)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(
            content=result,
            media_type="model/gltf-binary",
            headers={
                "X-Capture-Points": str(point_count),
                "X-Capture-Views": str(len(payloads)),
                "X-Capture-Method": method,
            },
        )

    @app.post("/v1/ocr", dependencies=[Depends(verify_token)])
    async def ocr(
        file: UploadFile = File(...),
        svc: WorkerService = Depends(get_service),
    ) -> dict[str, Any]:
        """Local OCR for images and PDFs through RapidOCR (no cloud calls)."""
        filename = file.filename or "document.png"
        content_type = (file.content_type or "").split(";")[0].strip().lower()
        suffix = Path(filename).suffix.lower()
        allowed_docs = ALLOWED_PHOTO_TYPES | {"application/pdf", "application/octet-stream", ""}
        allowed_suffixes = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff", ".pdf"}
        if (content_type and content_type not in allowed_docs) or (suffix and suffix not in allowed_suffixes):
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="OCR accepts PNG, JPEG, WebP, TIFF or PDF files",
            )
        data = await file.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Document is too large")
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Document is empty")
        try:
            return svc.recognize_document(data, filename)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    @app.post("/v1/sketch", dependencies=[Depends(verify_token)])
    async def sketch(
        sketch: UploadFile = File(...),
        prompt: str = Form(...),
        negative_prompt: str = Form(default=""),
        steps: int = Form(default=0),
        guidance: float = Form(default=-1.0),
        seed: int | None = Form(default=None),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        """Local sketch-conditioned image generation (ControlNet + SD 1.5)."""
        cleaned = " ".join(prompt.split())
        if not cleaned:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Prompt cannot be empty")
        if len(cleaned) > 1000:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Prompt is longer than 1000 characters")
        if steps < 0 or steps > 80:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Steps must be between 0 and 80")
        content_type = (sketch.content_type or "").split(";")[0].strip().lower()
        if content_type and content_type not in ALLOWED_PHOTO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Sketch must be JPEG, PNG or WebP",
            )
        data = await sketch.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Sketch is too large")
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Sketch is empty")
        try:
            result = svc.generate_sketch(
                data,
                cleaned,
                negative_prompt=" ".join(negative_prompt.split())[:500],
                steps=steps,
                guidance=guidance if guidance > 0 else None,
                seed=seed,
            )
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=result, media_type="image/png")

    @app.post("/v1/pose/video", dependencies=[Depends(verify_token)])
    async def pose_video(
        video: UploadFile = File(...),
        svc: WorkerService = Depends(get_service),
    ) -> dict[str, Any]:
        """Extract MediaPipe Pose landmarks per sampled frame for local Choreo skeletal transfer."""
        content_type = (video.content_type or "").split(";")[0].strip().lower()
        if content_type and content_type not in ALLOWED_VIDEO_TYPES:
            raise HTTPException(status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail="Video must be MP4, WebM or MOV")
        data = await video.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Video is too large")
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Video is empty")
        try:
            frames = await run_in_threadpool(svc.extract_pose_video, data)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return {
            "frames": frames,
            "frame_count": len(frames),
            "fps": 4,
            "label": "Local MediaPipe Pose landmarks",
            "note": "Pose landmarks extracted locally per sampled frame; no cloud call.",
        }

    @app.post("/v1/stitch", dependencies=[Depends(verify_token)])
    async def stitch_panorama_route(
        photos: list[UploadFile] = File(...),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        """Stitch overlapping photos into a local 2:1 panorama PNG with OpenCV."""
        if len(photos) < 2:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Upload at least two photos")
        if len(photos) > 8:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Upload up to 8 photos")
        payloads: list[bytes] = []
        for photo in photos:
            content_type = (photo.content_type or "").split(";")[0].strip().lower()
            if content_type and content_type not in ALLOWED_PHOTO_TYPES:
                raise HTTPException(status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail="Photos must be JPEG, PNG or WebP")
            data = await photo.read(settings.max_audio_bytes + 1)
            if len(data) > settings.max_audio_bytes:
                raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Photo is too large")
            if data:
                payloads.append(data)
        if len(payloads) < 2:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Upload at least two non-empty photos")
        try:
            result = svc.stitch_panorama(payloads)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=result, media_type="image/png", headers={"X-Stitch-Views": str(len(payloads))})

    @app.post("/v1/sense/face", dependencies=[Depends(verify_token)])
    async def sense_face(
        media: UploadFile = File(...),
        svc: WorkerService = Depends(get_service),
    ) -> dict[str, Any]:
        """Local MediaPipe face signals (landmarks/blendshape heuristics, no cloud calls)."""
        content_type = (media.content_type or "").split(";")[0].strip().lower()
        suffix = Path(media.filename or "").suffix.lower()
        if content_type and content_type not in ALLOWED_EXPRESS_MEDIA_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Media must be a JPEG/PNG/WebP image or MP4/WebM/MOV video",
            )
        is_video = content_type.startswith("video/") or suffix in {".mp4", ".webm", ".mov"}
        data = await media.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Media is too large")
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Media is empty")
        try:
            result = svc.analyze_face_signals(data, is_video=is_video)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        result["source"] = "video" if is_video else "image"
        return result

    @app.post("/v1/sense/audio", dependencies=[Depends(verify_token)])
    async def sense_audio(
        audio: UploadFile = File(...),
        svc: WorkerService = Depends(get_service),
    ) -> dict[str, Any]:
        """Local audio emotion/prosody analysis (wav2vec2 classifier + numpy prosody)."""
        content_type = (audio.content_type or "").split(";")[0].strip().lower()
        if content_type and content_type not in ALLOWED_AUDIO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Audio must be WAV, MP3, M4A, OGG, FLAC or WebM",
            )
        data = await audio.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Audio is too large")
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Audio is empty")
        suffix = Path(audio.filename or "audio.wav").suffix[:8].lower() or ".wav"
        try:
            result = svc.analyze_audio_emotion(data, suffix=suffix)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return result

    @app.post("/v1/verify/image", dependencies=[Depends(verify_token)])
    async def verify_image(
        image: UploadFile = File(...),
        svc: WorkerService = Depends(get_service),
    ) -> dict[str, Any]:
        """Local AI-generated image detector (classifier heuristic)."""
        content_type = (image.content_type or "").split(";")[0].strip().lower()
        if content_type and content_type not in ALLOWED_PHOTO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Picture must be JPEG, PNG or WebP",
            )
        data = await image.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Picture is too large")
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Picture is empty")
        try:
            return svc.verify_image(data)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    @app.post("/v1/verify/video", dependencies=[Depends(verify_token)])
    async def verify_video(
        video: UploadFile = File(...),
        svc: WorkerService = Depends(get_service),
    ) -> dict[str, Any]:
        """Local AI-generated video detector (samples up to 3 frames and classifies them)."""
        content_type = (video.content_type or "").split(";")[0].strip().lower()
        if content_type and content_type not in ALLOWED_VIDEO_TYPES:
            raise HTTPException(status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail="Video must be MP4, WebM or MOV")
        data = await video.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Video is too large")
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Video is empty")
        try:
            return svc.verify_video(data)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    @app.post("/v1/pronounce", dependencies=[Depends(verify_token)])
    async def pronounce(
        audio: UploadFile = File(...),
        expected_text: str = Form(...),
        svc: WorkerService = Depends(get_service),
    ) -> dict[str, Any]:
        """Local phoneme recognition compared with dictionary phonemes for a pronunciation score."""
        expected = " ".join(expected_text.split())
        if not expected:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Expected text is empty")
        if len(expected) > 500:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Expected text is too long")
        content_type = (audio.content_type or "").split(";")[0].strip().lower()
        if content_type and content_type not in ALLOWED_AUDIO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Audio must be WAV, MP3, M4A, OGG, FLAC or WebM",
            )
        data = await audio.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Audio is too large")
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Audio is empty")
        suffix = Path(audio.filename or "audio.wav").suffix[:8].lower() or ".wav"
        try:
            return svc.score_pronunciation(data, expected, suffix=suffix)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    @app.post("/v1/diarize", dependencies=[Depends(verify_token)])
    async def diarize(
        audio: UploadFile = File(...),
        svc: WorkerService = Depends(get_service),
    ) -> dict[str, Any]:
        """Local acoustic speaker diarization (transcript segments + ECAPA embeddings)."""
        content_type = (audio.content_type or "").split(";")[0].strip().lower()
        if content_type and content_type not in ALLOWED_AUDIO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Audio must be WAV, MP3, M4A, OGG, FLAC or WebM",
            )
        data = await audio.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Audio is too large")
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Audio is empty")
        suffix = Path(audio.filename or "audio.wav").suffix[:8].lower() or ".wav"
        try:
            return svc.diarize_audio(data, suffix=suffix)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    @app.post("/v1/restyle", dependencies=[Depends(verify_token)])
    async def restyle(
        video: UploadFile = File(...),
        prompt: str = Form(...),
        strength: float = Form(default=0.35),
        seed: int | None = Form(default=None),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        """Local AI video restyle: frame-wise diffusers img2img + ffmpeg encode."""
        cleaned = " ".join(prompt.split())
        if not cleaned:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Prompt cannot be empty")
        if len(cleaned) > 600:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Prompt is too long")
        if strength <= 0 or strength > 1:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Strength must be between 0 and 1")
        content_type = (video.content_type or "").split(";")[0].strip().lower()
        if content_type and content_type not in ALLOWED_VIDEO_TYPES:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Video must be MP4, WebM or MOV",
            )
        data = await video.read(settings.max_audio_bytes + 1)
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Video is too large")
        if not data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Video is empty")
        try:
            result = svc.restyle_video(data, cleaned, strength=strength, seed=seed)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=result, media_type="video/mp4")

    @app.post("/v1/dress", dependencies=[Depends(verify_token)])
    async def dress(
        person: UploadFile = File(...),
        garment: UploadFile = File(...),
        svc: WorkerService = Depends(get_service),
    ) -> Response:
        """Local try-on heuristic: rembg garment cutout overlay positioned by MediaPipe pose."""
        person_type = (person.content_type or "").split(";")[0].strip().lower()
        garment_type = (garment.content_type or "").split(";")[0].strip().lower()
        if (person_type and person_type not in ALLOWED_PHOTO_TYPES) or (garment_type and garment_type not in ALLOWED_PHOTO_TYPES):
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Person and garment must be JPEG, PNG or WebP",
            )
        person_data = await person.read(settings.max_audio_bytes + 1)
        garment_data = await garment.read(settings.max_audio_bytes + 1)
        if len(person_data) > settings.max_audio_bytes or len(garment_data) > settings.max_audio_bytes:
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Image is too large")
        if not person_data or not garment_data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Person and garment are both required")
        try:
            result = svc.dress_tryon(person_data, garment_data)
        except WorkerError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        return Response(content=result, media_type="image/png")

    @app.post("/v1/translate", dependencies=[Depends(verify_token)])
    async def translate_local(
        text: str = Form(default=""),
        target_language: str = Form(...),
        source_language: str = Form(default=""),
        svc: WorkerService = Depends(get_service),
    ) -> dict[str, Any]:
        """Optional local translation through a configured SeamlessM4T model; no cloud calls."""
        cleaned = " ".join(str(text or "").split())
        if not cleaned:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Text is empty")
        if len(cleaned) > 4000:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Text is too long")
        tgt = str(target_language or "").strip().lower()
        if not tgt:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Target language is required",
            )
        if len(tgt) > 32 or len(str(source_language or "").strip()) > 32:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Language code is too long")
        try:
            return svc.translate_text(cleaned, tgt, str(source_language or "").strip().lower())
        except WorkerError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    f"Local translation model ({settings.translate_model}) is not installed or could not load "
                    f"in this worker ({exc}). Dub Studio still works with its local STT + configured LLM + TTS path."
                ),
            ) from exc

    return app


app = create_app()
