"""Persistent MuseTalk 1.5 renderer for Avatar.

Runs inside the separate MuseTalk Python 3.10 environment (torch 2.0.1 + mmcv/mmdet/mmpose) with
the MuseTalk checkout as the working directory. Models are loaded once at startup and photos are
cached by content hash, so a video reply no longer pays model-load time on every request.

    uvicorn musetalk_server:app --host 127.0.0.1 --port 8794

Run it via deploy/avatar-musetalk-start.sh, which sets PYTHONPATH so this module can be imported
from the main Avatar checkout while `musetalk.*` imports resolve from third_party/MuseTalk.
"""

from __future__ import annotations

import hashlib
import os
import shutil
import subprocess
import tempfile
import threading
import traceback
from collections import OrderedDict
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import torch
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import Response
from starlette.concurrency import run_in_threadpool
from transformers import WhisperModel

from musetalk.utils.audio_processor import AudioProcessor
from musetalk.utils.blending import get_image_blending, get_image_prepare_material
from musetalk.utils.face_parsing import FaceParsing
from musetalk.utils.preprocessing import get_landmark_and_bbox
from musetalk.utils.utils import datagen, load_all_model

FPS = 25
BATCH_SIZE = 20
EXTRA_MARGIN = 10
MAX_CACHE = 8
FFMPEG_FALLBACK = "ffmpeg"


@dataclass
class PreparedAvatar:
    frames: list[Any]
    coords: list[Any]
    latents: list[Any]
    masks: list[Any]
    mask_coords: list[Any]


class MuseTalkRenderer:
    def __init__(self) -> None:
        self.device = torch.device("cuda:0" if torch.cuda.is_available() else "cpu")
        self.ready = False
        self.loading = False
        self.error: str | None = None
        self._lock = threading.Lock()
        self._cache: OrderedDict[str, PreparedAvatar] = OrderedDict()
        self._ffmpeg = self._resolve_ffmpeg()
        self.vae: Any = None
        self.unet: Any = None
        self.pe: Any = None
        self.timesteps: Any = None
        self.audio_processor: Any = None
        self.whisper: Any = None
        self.fp: Any = None
        self.weight_dtype: Any = None

    def _resolve_ffmpeg(self) -> str:
        candidate = Path.cwd() / "ffmpeg-static" / "ffmpeg"
        if candidate.exists():
            return str(candidate)
        env = os.environ.get("FFMPEG_PATH")
        if env and Path(env).exists():
            return env
        found = shutil.which("ffmpeg")
        if found:
            return found
        return FFMPEG_FALLBACK

    def load(self) -> None:
        self.loading = True
        self.error = None
        try:
            vae, unet, pe = load_all_model(
                unet_model_path="models/musetalkV15/unet.pth",
                vae_type="sd-vae",
                unet_config="models/musetalkV15/musetalk.json",
                device=self.device,
            )
            pe = pe.half().to(self.device)
            vae.vae = vae.vae.half().to(self.device)
            unet.model = unet.model.half().to(self.device)
            self.vae, self.unet, self.pe = vae, unet, pe
            self.timesteps = torch.tensor([0], device=self.device)
            self.weight_dtype = unet.model.dtype
            self.audio_processor = AudioProcessor(feature_extractor_path="./models/whisper")
            whisper = WhisperModel.from_pretrained("./models/whisper")
            self.whisper = whisper.to(device=self.device, dtype=self.weight_dtype).eval()
            self.whisper.requires_grad_(False)
            self.fp = FaceParsing(left_cheek_width=90, right_cheek_width=90)
            self.ready = True
        except Exception as exc:  # pragma: no cover - startup environment dependent
            self.error = f"{exc.__class__.__name__}: {exc}"
            traceback.print_exc()
        finally:
            self.loading = False

    def _run(self, args: list[str], timeout: int = 180) -> None:
        proc = subprocess.run(
            args, capture_output=True, text=True, timeout=timeout, check=False
        )
        if proc.returncode != 0:
            tail = (proc.stderr or proc.stdout or "").strip()[-500:]
            raise RuntimeError(f"ffmpeg failed ({proc.returncode}): {tail}")

    def _prepare_avatar(self, photo_bytes: bytes) -> PreparedAvatar:
        key = hashlib.sha256(photo_bytes).hexdigest()
        cached = self._cache.get(key)
        if cached is not None:
            self._cache.move_to_end(key)
            return cached

        with tempfile.TemporaryDirectory(prefix="avatar-mt-photo-") as tmp:
            photo_path = Path(tmp) / "photo.png"
            photo_path.write_bytes(photo_bytes)
            coords, frames = get_landmark_and_bbox([str(photo_path)], 0)
        placeholder = (0.0, 0.0, 0.0, 0.0)
        if not frames:
            raise ValueError("No face detected in the persona photo")
        clean_coords: list[list[float]] = []
        clean_frames: list[Any] = []
        for bbox, frame in zip(coords, frames):
            if tuple(bbox) == placeholder:
                continue
            x1, y1, x2, y2 = [int(v) for v in bbox]
            y2 = min(y2 + EXTRA_MARGIN, frame.shape[0])
            clean_coords.append([x1, y1, x2, y2])
            clean_frames.append(frame)
        if not clean_frames:
            raise ValueError("No face detected in the persona photo")

        latents: list[Any] = []
        for bbox, frame in zip(clean_coords, clean_frames):
            x1, y1, x2, y2 = bbox
            crop = frame[y1:y2, x1:x2]
            resized = cv2.resize(crop, (256, 256), interpolation=cv2.INTER_LANCZOS4)
            latents.append(self.vae.get_latents_for_unet(resized))

        frame_cycle = clean_frames + clean_frames[::-1]
        coord_cycle = clean_coords + clean_coords[::-1]
        latent_cycle = latents + latents[::-1]
        masks: list[Any] = []
        mask_coords: list[Any] = []
        for frame, bbox in zip(frame_cycle, coord_cycle):
            x1, y1, x2, y2 = bbox
            mask, crop_box = get_image_prepare_material(
                frame, [x1, y1, x2, y2], fp=self.fp, mode="jaw"
            )
            masks.append(mask)
            mask_coords.append(crop_box)

        prepared = PreparedAvatar(frame_cycle, coord_cycle, latent_cycle, masks, mask_coords)
        self._cache[key] = prepared
        while len(self._cache) > MAX_CACHE:
            self._cache.popitem(last=False)
        return prepared

    def _prepare_audio(self, audio_bytes: bytes, suffix: str, work: Path) -> Path:
        clean_suffix = suffix if suffix.startswith(".") and len(suffix) <= 10 else ".wav"
        raw = work / f"audio_in{clean_suffix}"
        raw.write_bytes(audio_bytes)
        wav = work / "audio.wav"
        self._run(
            [
                self._ffmpeg,
                "-y",
                "-v",
                "error",
                "-i",
                str(raw),
                "-ac",
                "1",
                "-ar",
                "24000",
                "-c:a",
                "pcm_s16le",
                str(wav),
            ],
            timeout=60,
        )
        return wav

    @torch.no_grad()
    def render(self, photo_bytes: bytes, audio_bytes: bytes, audio_suffix: str) -> bytes:
        if not self.ready:
            raise RuntimeError(self.error or "MuseTalk models are not loaded yet")
        with self._lock:
            avatar = self._prepare_avatar(photo_bytes)
            with tempfile.TemporaryDirectory(prefix="avatar-mt-render-") as tmp_name:
                tmp = Path(tmp_name)
                wav = self._prepare_audio(audio_bytes, audio_suffix, tmp)
                features, audio_length = self.audio_processor.get_audio_feature(
                    str(wav), weight_dtype=self.weight_dtype
                )
                chunks = self.audio_processor.get_whisper_chunk(
                    features,
                    self.device,
                    self.weight_dtype,
                    self.whisper,
                    audio_length,
                    fps=FPS,
                    audio_padding_length_left=2,
                    audio_padding_length_right=2,
                )
                if len(chunks) == 0:
                    raise ValueError("Audio contains no speech")
                frames_dir = tmp / "frames"
                frames_dir.mkdir(parents=True, exist_ok=True)
                idx = 0
                generator = datagen(chunks, avatar.latents, BATCH_SIZE)
                for whisper_batch, latent_batch in generator:
                    audio_feature_batch = self.pe(whisper_batch.to(self.device))
                    latent_batch = latent_batch.to(device=self.device, dtype=self.unet.model.dtype)
                    pred_latents = self.unet.model(
                        latent_batch,
                        self.timesteps,
                        encoder_hidden_states=audio_feature_batch,
                    ).sample
                    pred_latents = pred_latents.to(device=self.device, dtype=self.vae.vae.dtype)
                    reconstructed = self.vae.decode_latents(pred_latents)
                    for res_frame in reconstructed:
                        bbox = avatar.coords[idx % len(avatar.coords)]
                        ori_frame = avatar.frames[idx % len(avatar.frames)]
                        x1, y1, x2, y2 = bbox
                        try:
                            resized = cv2.resize(res_frame.astype(np.uint8), (x2 - x1, y2 - y1))
                        except Exception:
                            idx += 1
                            continue
                        mask = avatar.masks[idx % len(avatar.masks)]
                        mask_crop_box = avatar.mask_coords[idx % len(avatar.mask_coords)]
                        combined = get_image_blending(
                            ori_frame, resized, bbox, mask, mask_crop_box
                        )
                        cv2.imwrite(str(frames_dir / f"{idx:08d}.png"), combined)
                        idx += 1
                if idx == 0:
                    raise RuntimeError("Lip-sync produced no frames")
                temp_video = tmp / "temp.mp4"
                output_video = tmp / "out.mp4"
                self._run(
                    [
                        self._ffmpeg,
                        "-y",
                        "-v",
                        "warning",
                        "-r",
                        str(FPS),
                        "-f",
                        "image2",
                        "-i",
                        str(frames_dir / "%08d.png"),
                        "-vcodec",
                        "libx264",
                        "-vf",
                        "format=yuv420p",
                        "-crf",
                        "18",
                        str(temp_video),
                    ]
                )
                self._run(
                    [
                        self._ffmpeg,
                        "-y",
                        "-v",
                        "warning",
                        "-i",
                        str(wav),
                        "-i",
                        str(temp_video),
                        str(output_video),
                    ]
                )
                return output_video.read_bytes()


renderer = MuseTalkRenderer()


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    thread = threading.Thread(target=renderer.load, name="musetalk-load", daemon=True)
    thread.start()
    yield


app = FastAPI(title="Avatar MuseTalk server", lifespan=lifespan)


@app.get("/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok" if renderer.ready else "loading",
        "ready": renderer.ready,
        "loading": renderer.loading,
        "device": str(renderer.device),
        "error": renderer.error,
    }


@app.post("/render")
async def render(
    photo: UploadFile = File(...),
    audio: UploadFile = File(...),
) -> Response:
    if not renderer.ready:
        raise HTTPException(
            status_code=503,
            detail=renderer.error or "MuseTalk models are still loading",
        )
    photo_bytes = await photo.read()
    audio_bytes = await audio.read()
    if not photo_bytes or not audio_bytes:
        raise HTTPException(status_code=400, detail="Photo and audio are both required")
    suffix = Path(audio.filename or "audio.wav").suffix[:10] or ".wav"
    try:
        video = await run_in_threadpool(renderer.render, photo_bytes, audio_bytes, suffix)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail=f"MuseTalk render failed ({exc.__class__.__name__})",
        ) from exc
    return Response(content=video, media_type="video/mp4")
