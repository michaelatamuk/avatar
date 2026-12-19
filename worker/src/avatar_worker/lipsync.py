"""MuseTalk lip-sync runner.

MuseTalk needs an older Python/CUDA stack (torch 2.0.1 + mmcv/mmdet/mmpose), so it lives in its own
virtual environment under ``third_party/MuseTalk`` and is invoked as a subprocess. The worker itself
only depends on ffmpeg-static inside that directory for image/audio normalization.
"""

from __future__ import annotations

import shutil
import subprocess
import tempfile
import uuid
import wave
from pathlib import Path

import httpx

from avatar_worker.config import WorkerSettings

PHOTO_MIME = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}
AUDIO_MIME = {
    ".wav": "audio/wav",
    ".webm": "audio/webm",
    ".mp3": "audio/mpeg",
    ".ogg": "audio/ogg",
    ".m4a": "audio/mp4",
    ".aac": "audio/aac",
    ".flac": "audio/flac",
}


class LipsyncError(RuntimeError):
    """Raised when lip-sync rendering is unavailable or fails."""


class MuseTalkLipsync:
    def __init__(
        self,
        settings: WorkerSettings,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._dir = Path(settings.musetalk_dir).expanduser() if settings.musetalk_dir else None
        self._python = (
            Path(settings.musetalk_python).expanduser() if settings.musetalk_python else None
        )
        self._fps = settings.musetalk_fps
        self._timeout = settings.musetalk_timeout_seconds
        self._server_url = settings.musetalk_server_url.strip().rstrip("/")
        self._transport = transport
        self._burn_in = settings.burn_in_label
        self._label_text = settings.label_text.strip() or "AI-generated content"
        self._label_font = settings.label_font.strip()
        self._default_aspect = settings.video_aspect.strip() or "original"

    @property
    def repo_dir(self) -> Path | None:
        if self._dir is None:
            return None
        return self._dir.resolve()

    @property
    def python(self) -> Path | None:
        if self._python is not None:
            return self._python
        if self.repo_dir is None:
            return None
        candidate = self.repo_dir / ".venv" / "bin" / "python"
        return candidate if candidate.exists() else None

    def available(self) -> bool:
        if self._server_url:
            return True
        repo = self.repo_dir
        python = self.python
        if repo is None or python is None or not python.exists():
            return False
        return (repo / "scripts" / "realtime_inference.py").is_file() and (
            repo / "models" / "musetalkV15" / "unet.pth"
        ).is_file()

    def _ffmpeg(self) -> str:
        if self.repo_dir is None:
            raise LipsyncError("MuseTalk directory is not configured")
        candidate = self.repo_dir / "ffmpeg-static" / "ffmpeg"
        if candidate.exists():
            return str(candidate)
        system = shutil.which("ffmpeg")
        if system:
            return system
        raise LipsyncError("ffmpeg is required for lip-sync image conversion")

    def _run(self, args: list[str], cwd: Path, timeout: int) -> None:
        proc = subprocess.run(
            args,
            cwd=str(cwd),
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
        if proc.returncode != 0:
            tail = (proc.stderr or proc.stdout or "").strip()[-500:]
            raise LipsyncError(f"MuseTalk failed (exit {proc.returncode}): {tail}")

    def _render_via_server(self, photo_path: Path, audio_path: Path) -> bytes:
        photo_suffix = photo_path.suffix.lower()
        audio_suffix = audio_path.suffix.lower()
        files = {
            "photo": (
                f"photo{photo_suffix or '.png'}",
                photo_path.read_bytes(),
                PHOTO_MIME.get(photo_suffix, "image/png"),
            ),
            "audio": (
                f"audio{audio_suffix or '.wav'}",
                audio_path.read_bytes(),
                AUDIO_MIME.get(audio_suffix, "audio/wav"),
            ),
        }
        try:
            with httpx.Client(timeout=self._timeout, transport=self._transport) as client:
                response = client.post(f"{self._server_url}/render", files=files)
        except httpx.HTTPError as exc:
            raise LipsyncError(f"MuseTalk server unreachable ({exc.__class__.__name__})") from exc
        if response.status_code != 200:
            detail = ""
            try:
                body = response.json()
                if isinstance(body, dict) and isinstance(body.get("detail"), str):
                    detail = body["detail"][:300]
            except ValueError:
                detail = ""
            raise LipsyncError(detail or f"MuseTalk server returned HTTP {response.status_code}")
        video = response.content
        if not video:
            raise LipsyncError("MuseTalk server returned an empty video")
        return video

    def _font_path(self) -> str | None:
        candidates: list[str] = []
        if self._label_font:
            candidates.append(self._label_font)
        candidates.extend(
            [
                "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
                "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
                "C:/Windows/Fonts/arialbd.ttf",
                "C:/Windows/Fonts/arial.ttf",
                "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
            ]
        )
        for candidate in candidates:
            path = Path(candidate).expanduser()
            if path.is_file():
                return str(path)
        return None

    @staticmethod
    def _audio_duration(audio_path: Path | None) -> float:
        if audio_path is None:
            return 0.0
        try:
            with wave.open(str(audio_path), "rb") as handle:
                rate = handle.getframerate()
                if rate <= 0:
                    return 0.0
                return handle.getnframes() / float(rate)
        except (wave.Error, OSError, EOFError):
            return 0.0

    @staticmethod
    def _escape_drawtext(text_value: str) -> str:
        return text_value.replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")

    def _caption_filters(
        self, font_filter: str, captions: list[str], audio_path: Path | None
    ) -> list[str]:
        duration = self._audio_duration(audio_path)
        cues = [" ".join(str(item).split())[:160] for item in captions if str(item).strip()][:80]
        if duration <= 0 or not cues:
            return []
        weights = [max(1, len(cue)) for cue in cues]
        total_weight = float(sum(weights))
        cursor = 0.0
        filters: list[str] = []
        for cue, weight in zip(cues, weights, strict=True):
            start = cursor
            end = min(duration, cursor + duration * weight / total_weight)
            cursor = end
            text_filter = self._escape_drawtext(cue)
            filters.append(
                f"drawtext=fontfile='{font_filter}':text='{text_filter}':expansion=none:"
                "fontcolor=white@0.96:fontsize='max(16,h/28)':box=1:boxcolor=black@0.62:"
                "boxborderw=10:x=(w-text_w)/2:y=h-th-56:"
                f"enable='between(t,{start:.2f},{end:.2f})'"
            )
        return filters

    def _postprocess(
        self,
        video: bytes,
        aspect: str = "original",
        captions: list[str] | None = None,
        audio_path: Path | None = None,
    ) -> bytes:
        """Crop to a requested aspect ratio and overlay the AI label and burned-in captions."""
        if aspect not in {"original", "16:9", "9:16"}:
            raise LipsyncError("Unsupported aspect ratio")
        caption_cues = captions or []
        if not video or (not self._burn_in and aspect == "original" and not caption_cues):
            return video
        try:
            ffmpeg = self._ffmpeg()
        except LipsyncError:
            return video
        filters: list[str] = []
        if aspect == "16:9":
            filters.append(
                "crop=w='trunc(min(iw,ih*16/9)/2)*2':h='trunc(min(ih,iw*9/16)/2)*2':"
                "x='(iw-ow)/2':y='(ih-oh)/2'"
            )
        elif aspect == "9:16":
            filters.append(
                "crop=w='trunc(min(iw,ih*9/16)/2)*2':h='trunc(min(ih,iw*16/9)/2)*2':"
                "x='(iw-ow)/2':y='(ih-oh)/2'"
            )
        font = self._font_path()
        if font is not None:
            font_filter = font.replace("\\", "/").replace(":", "\\:")
            if caption_cues:
                filters.extend(self._caption_filters(font_filter, caption_cues, audio_path))
            if self._burn_in:
                text_filter = self._escape_drawtext(self._label_text)
                filters.append(
                    f"drawtext=fontfile='{font_filter}':text='{text_filter}':expansion=none:"
                    "fontcolor=white@0.92:fontsize=22:box=1:boxcolor=black@0.55:boxborderw=8:"
                    "x=w-tw-18:y=h-th-18"
                )
        if not filters:
            return video
        filter_graph = ",".join(filters)
        try:
            with tempfile.TemporaryDirectory(prefix="avatar-label-") as tmp:
                source = Path(tmp) / "source.mp4"
                target = Path(tmp) / "labeled.mp4"
                source.write_bytes(video)
                proc = subprocess.run(
                    [
                        ffmpeg,
                        "-y",
                        "-v",
                        "error",
                        "-i",
                        str(source),
                        "-vf",
                        filter_graph,
                        "-c:v",
                        "libx264",
                        "-preset",
                        "veryfast",
                        "-crf",
                        "20",
                        "-pix_fmt",
                        "yuv420p",
                        "-c:a",
                        "copy",
                        "-movflags",
                        "+faststart",
                        str(target),
                    ],
                    capture_output=True,
                    text=True,
                    timeout=180,
                    check=False,
                )
                if proc.returncode != 0 or not target.is_file():
                    tail = (proc.stderr or proc.stdout or "").strip()[-300:]
                    raise LipsyncError(f"Could not burn in the AI label: {tail or 'ffmpeg failed'}")
                return target.read_bytes()
        except subprocess.TimeoutExpired as exc:
            raise LipsyncError("Burning in the AI label timed out") from exc
        except OSError as exc:
            raise LipsyncError(f"Burning in the AI label failed: {exc.__class__.__name__}") from exc

    def render(
        self,
        photo_path: Path,
        audio_path: Path,
        aspect: str | None = None,
        captions: list[str] | None = None,
    ) -> bytes:
        if not self.available():
            raise LipsyncError("MuseTalk is not available on this worker")
        chosen_aspect = self._default_aspect if aspect is None else aspect
        if chosen_aspect not in {"original", "16:9", "9:16"}:
            raise LipsyncError("Unsupported aspect ratio")
        if self._server_url:
            return self._postprocess(
                self._render_via_server(photo_path, audio_path),
                chosen_aspect,
                captions,
                audio_path,
            )
        repo = self.repo_dir
        python = self.python
        assert repo is not None and python is not None
        ffmpeg = self._ffmpeg()
        task_id = f"avatar_{uuid.uuid4().hex[:10]}"
        work = Path(tempfile.mkdtemp(prefix="avatar-muse-"))
        avatar_dir = repo / "results" / "v15" / "avatars" / task_id
        try:
            photo_dir = work / "photo"
            photo_dir.mkdir(parents=True, exist_ok=True)
            png_path = photo_dir / "00000001.png"
            self._run(
                [
                    ffmpeg,
                    "-y",
                    "-v",
                    "error",
                    "-i",
                    str(photo_path),
                    "-frames:v",
                    "1",
                    str(png_path),
                ],
                cwd=work,
                timeout=60,
            )
            if not png_path.is_file():
                raise LipsyncError("Could not convert the persona photo to PNG")

            wav_path = work / "audio.wav"
            self._run(
                [
                    ffmpeg,
                    "-y",
                    "-v",
                    "error",
                    "-i",
                    str(audio_path),
                    "-ac",
                    "1",
                    "-ar",
                    "24000",
                    "-c:a",
                    "pcm_s16le",
                    str(wav_path),
                ],
                cwd=work,
                timeout=60,
            )
            if not wav_path.is_file():
                raise LipsyncError("Could not normalize the audio track")

            config_path = work / "inference.yaml"
            config_path.write_text(
                f"{task_id}:\n"
                "  preparation: True\n"
                "  bbox_shift: 0\n"
                f'  video_path: "{photo_dir.as_posix()}"\n'
                "  audio_clips:\n"
                f'    audio_0: "{wav_path.as_posix()}"\n',
                encoding="utf-8",
            )
            self._run(
                [
                    str(python),
                    "-m",
                    "scripts.realtime_inference",
                    "--inference_config",
                    str(config_path),
                    "--result_dir",
                    str(work / "results"),
                    "--unet_model_path",
                    "models/musetalkV15/unet.pth",
                    "--unet_config",
                    "models/musetalkV15/musetalk.json",
                    "--version",
                    "v15",
                    "--fps",
                    str(self._fps),
                    "--ffmpeg_path",
                    str(repo / "ffmpeg-static"),
                ],
                cwd=repo,
                timeout=self._timeout,
            )
            output = avatar_dir / "vid_output" / "audio_0.mp4"
            if not output.is_file():
                raise LipsyncError("MuseTalk finished without producing a video file")
            return self._postprocess(output.read_bytes(), chosen_aspect, captions, audio_path)
        except subprocess.TimeoutExpired as exc:
            raise LipsyncError("Lip-sync rendering timed out") from exc
        except OSError as exc:
            raise LipsyncError(f"Lip-sync process failed: {exc.__class__.__name__}") from exc
        finally:
            shutil.rmtree(work, ignore_errors=True)
            shutil.rmtree(avatar_dir, ignore_errors=True)
