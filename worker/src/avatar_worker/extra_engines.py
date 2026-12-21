"""Additional local-only engines: AI-image detector, phoneme scoring, diarization, AI video restyle, try-on."""

from __future__ import annotations

import io
import os
import shutil
import subprocess
import tempfile
import threading
from pathlib import Path
from typing import Any

from avatar_worker.config import WorkerSettings
from avatar_worker.engines import EngineError, decode_audio_16k


def _find_ffmpeg(settings: WorkerSettings) -> str:
    candidates = [
        str(getattr(settings, "ffmpeg_path", "") or "").strip(),
        os.environ.get("AVATAR_FFMPEG_PATH", "").strip(),
        shutil.which("ffmpeg") or "",
    ]
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            return candidate
    raise EngineError("Local ffmpeg was not found on the worker; set AVATAR_WORKER_FFMPEG_PATH or AVATAR_FFMPEG_PATH")


def _run_ffmpeg(command: list[str], timeout: int = 300) -> None:
    try:
        completed = subprocess.run(command, capture_output=True, timeout=timeout, check=False)
    except (OSError, subprocess.SubprocessError) as exc:
        raise EngineError(f"ffmpeg failed to start: {exc.__class__.__name__}") from exc
    if completed.returncode != 0:
        detail = completed.stderr.decode("utf-8", "replace").strip().splitlines()
        tail = detail[-1][:200] if detail else f"exit code {completed.returncode}"
        raise EngineError(f"ffmpeg failed: {tail}")


class VerifyImageEngine:
    """Optional local AI-generated image detector (transformers image classifier)."""

    def __init__(self, settings: WorkerSettings) -> None:
        self.settings = settings
        self.device = settings.resolved_device()
        self.model_name = settings.verify_model
        self._pipe: Any = None
        self._lock = threading.Lock()

    def available(self) -> bool:
        backend = str(getattr(self.settings, "verify_backend", "transformers") or "none").strip().lower()
        if backend in {"", "none", "disabled"} or not self.model_name.strip():
            return False
        import importlib.util

        return importlib.util.find_spec("transformers") is not None and importlib.util.find_spec("torch") is not None

    def _get_pipe(self) -> Any:
        if self._pipe is not None:
            return self._pipe
        try:
            from transformers import pipeline
        except ImportError as exc:  # pragma: no cover - requires transformers
            raise EngineError("AI-image detector needs transformers and torch") from exc
        try:
            device = 0 if self.device.startswith("cuda") else -1
            self._pipe = pipeline("image-classification", model=self.model_name, device=device, top_k=10)
        except Exception as exc:  # pragma: no cover - model runtime dependent
            raise EngineError(f"Failed to load AI-image detector: {exc.__class__.__name__}") from exc
        return self._pipe

    def detect(self, image_bytes: bytes) -> dict[str, Any]:
        if not self.available():
            raise EngineError("AI-image detector is not available on this worker")
        from PIL import Image as PILImage

        try:
            with PILImage.open(io.BytesIO(image_bytes)) as source:
                image = source.convert("RGB")
        except Exception as exc:
            raise EngineError("Image is not a readable picture") from exc
        with self._lock:
            pipe = self._get_pipe()
            try:
                raw = pipe(image, top_k=10)
            except TypeError:
                raw = pipe(image)
            except Exception as exc:  # pragma: no cover - runtime dependent
                raise EngineError(f"AI-image detection failed: {exc.__class__.__name__}") from exc
        entries = raw if isinstance(raw, list) else [raw]
        if entries and isinstance(entries[0], list):
            entries = entries[0]
        labels: list[dict[str, Any]] = []
        for item in entries:
            if not isinstance(item, dict):
                continue
            label = str(item.get("label") or "")
            try:
                score = float(item.get("score") or 0.0)
            except (TypeError, ValueError):
                continue
            labels.append({"label": label, "score": round(score, 4)})
        labels.sort(key=lambda entry: -float(entry["score"]))
        if not labels:
            raise EngineError("AI-image detector returned no labels")
        ai_markers = ("artificial", "ai", "fake", "sdxl", "generated", "synthetic", "diffusion")
        human_markers = ("human", "real", "natural", "authentic", "photo")
        ai_score = sum(float(item["score"]) for item in labels if any(marker in item["label"].lower() for marker in ai_markers))
        human_score = sum(float(item["score"]) for item in labels if any(marker in item["label"].lower() for marker in human_markers))
        if ai_score <= 0.0 and human_score <= 0.0:
            top = labels[0]["label"].lower()
            ai_score = float(labels[0]["score"]) if any(marker in top for marker in ai_markers) else 0.0
        if ai_score > 0.0 or human_score > 0.0:
            total = max(1e-6, ai_score + human_score)
            ai_probability = ai_score / total
        else:
            ai_probability = 0.5
        ai_probability = max(0.0, min(1.0, ai_probability))
        return {
            "label": "Local AI-image detector (classifier)",
            "method": "transformers image-classification",
            "note": "Local image classifier heuristic; it can be wrong and is not forensic proof.",
            "local_only": True,
            "model": self.model_name,
            "ai_generated_probability": round(ai_probability, 4),
            "verdict": "likely_ai_generated" if ai_probability >= 0.5 else "likely_human_made",
            "labels": labels[:6],
        }


ARPABET_TO_IPA: dict[str, str] = {
    "AA": "ɑ",
    "AE": "æ",
    "AH": "ə",
    "AO": "ɔ",
    "AW": "aʊ",
    "AY": "aɪ",
    "B": "b",
    "CH": "tʃ",
    "D": "d",
    "DH": "ð",
    "EH": "ɛ",
    "ER": "ɜr",
    "EY": "eɪ",
    "F": "f",
    "G": "ɡ",
    "HH": "h",
    "IH": "ɪ",
    "IY": "i",
    "JH": "dʒ",
    "K": "k",
    "L": "l",
    "M": "m",
    "N": "n",
    "NG": "ŋ",
    "OW": "oʊ",
    "OY": "ɔɪ",
    "P": "p",
    "R": "r",
    "S": "s",
    "SH": "ʃ",
    "T": "t",
    "TH": "θ",
    "UH": "ʊ",
    "UW": "u",
    "V": "v",
    "W": "w",
    "Y": "j",
    "Z": "z",
    "ZH": "ʒ",
}


def _levenshtein(first: list[str], second: list[str]) -> int:
    if len(first) < len(second):
        first, second = second, first
    previous = list(range(len(second) + 1))
    for i, token_a in enumerate(first, start=1):
        current = [i]
        for j, token_b in enumerate(second, start=1):
            insert = current[j - 1] + 1
            delete = previous[j] + 1
            replace = previous[j - 1] + (0 if token_a == token_b else 1)
            current.append(min(insert, delete, replace))
        previous = current
    return previous[-1]


def text_to_phonemes(text: str) -> list[str]:
    import re

    words = re.findall(r"[a-zA-Z']+", text.lower())
    result: list[str] = []
    dictionary: Any = None
    try:
        import cmudict

        dictionary = cmudict.dict()
    except Exception:
        dictionary = None
    for word in words:
        phones: list[str] = []
        if dictionary is not None and word in dictionary:
            phones = list(dictionary[word][0])
        elif dictionary is not None and word.rstrip("s") in dictionary and word.endswith("s"):
            phones = list(dictionary[word.rstrip("s")][0]) + ["Z"]
        if not phones:
            for char in word:
                phones.append({"a": "AE", "e": "EH", "i": "IH", "o": "AA", "u": "AH"}.get(char, char.upper()))
        for phone in phones:
            base = "".join(ch for ch in phone if not ch.isdigit()).upper()
            if base in ARPABET_TO_IPA:
                result.append(ARPABET_TO_IPA[base])
    return result


def _normalise_phoneme_tokens(tokens: list[str]) -> list[str]:
    """Flatten phoneme tokens to comparable single IPA characters."""
    output: list[str] = []
    for token in tokens:
        cleaned = "".join(ch for ch in token.strip().lower() if ch not in "ˈˌːˑ.")
        for char in cleaned:
            mapped = {"ɹ": "r", "ɡ": "g", "ː": "", "ˑ": ""}.get(char, char)
            if mapped:
                output.append(mapped)
    return output


class PronounceEngine:
    """Optional local phoneme recognition + pronunciation similarity scoring."""

    def __init__(self, settings: WorkerSettings) -> None:
        self.settings = settings
        self.device = settings.resolved_device()
        self.model_name = settings.pronounce_model
        self._tokenizer: Any = None
        self._extractor: Any = None
        self._model: Any = None
        self._lock = threading.Lock()

    def available(self) -> bool:
        backend = str(getattr(self.settings, "pronounce_backend", "transformers") or "none").strip().lower()
        if backend in {"", "none", "disabled"} or not self.model_name.strip():
            return False
        import importlib.util

        return importlib.util.find_spec("transformers") is not None and importlib.util.find_spec("torch") is not None

    def load(self) -> None:
        try:
            import torch
            from transformers import Wav2Vec2CTCTokenizer, Wav2Vec2FeatureExtractor, Wav2Vec2ForCTC
        except ImportError as exc:  # pragma: no cover - requires transformers
            raise EngineError("Phoneme scoring needs transformers and torch") from exc
        try:
            tokenizer_cls: Any = Wav2Vec2CTCTokenizer
            extractor_cls: Any = Wav2Vec2FeatureExtractor
            model_cls: Any = Wav2Vec2ForCTC
            self._tokenizer = tokenizer_cls.from_pretrained(self.model_name)
            self._extractor = extractor_cls.from_pretrained(self.model_name)
            dtype = torch.float16 if self.device.startswith("cuda") else torch.float32
            model = model_cls.from_pretrained(self.model_name, torch_dtype=dtype)
            model.to(self.device)
            model.eval()
            self._model = model
        except Exception as exc:  # pragma: no cover - model runtime dependent
            raise EngineError(f"Failed to load phoneme model: {exc.__class__.__name__}: {exc}") from exc

    def score(self, audio_bytes: bytes, expected_text: str, suffix: str = ".wav") -> dict[str, Any]:
        if not self.available():
            raise EngineError("Phoneme scoring is not available on this worker")
        expected = " ".join(str(expected_text or "").split())
        if not expected:
            raise EngineError("Expected text is empty")
        allowed = {".wav", ".mp3", ".m4a", ".ogg", ".flac", ".webm", ".mp4", ".aac"}
        safe_suffix = suffix.lower() if suffix.lower() in allowed else ".wav"
        with tempfile.NamedTemporaryFile(delete=False, suffix=safe_suffix) as handle:
            handle.write(audio_bytes)
            temp_path = Path(handle.name)
        try:
            import numpy as np
            import torch

            samples = np.asarray(decode_audio_16k(temp_path), dtype=np.float32)
            with self._lock:
                if self._model is None:
                    self.load()
                try:
                    tokenizer = self._tokenizer
                    extractor = self._extractor
                    model = self._model
                    inputs = extractor(samples, sampling_rate=16000, return_tensors="pt")
                    values = inputs["input_values"].to(self.device)
                    if values.dtype != torch.float16 and self.device.startswith("cuda"):
                        values = values.to(torch.float16)
                    with torch.inference_mode():
                        logits = model(values).logits
                    ids = torch.argmax(logits, dim=-1)[0].tolist()
                    special = set(tokenizer.all_special_tokens)
                    collapsed: list[str] = []
                    previous: Any = None
                    for token_id in ids:
                        token = str(tokenizer.convert_ids_to_tokens(int(token_id)))
                        if token == previous:
                            continue
                        previous = token
                        if token in special or token in {"|", " "}:
                            continue
                        collapsed.append(token)
                    decoded = " ".join(collapsed)
                except Exception as exc:  # pragma: no cover - runtime dependent
                    raise EngineError(f"Phoneme recognition failed: {exc.__class__.__name__}") from exc
        finally:
            temp_path.unlink(missing_ok=True)
        expected_tokens = text_to_phonemes(expected)
        actual_tokens = _normalise_phoneme_tokens(str(decoded).replace("|", " ").split())
        if " " not in str(decoded).strip() and len(actual_tokens) == 1 and len(actual_tokens[0]) > 1:
            actual_tokens = _normalise_phoneme_tokens([str(decoded)])
        expected_tokens = _normalise_phoneme_tokens(expected_tokens)
        if not expected_tokens:
            raise EngineError("No phonemes could be derived from the expected text")
        if not actual_tokens:
            raise EngineError("No phonemes were recognized in the audio")
        distance = _levenshtein(expected_tokens, actual_tokens)
        denominator = max(len(expected_tokens), len(actual_tokens))
        accuracy = max(0.0, min(1.0, 1.0 - distance / max(1, denominator)))
        return {
            "label": "Local phoneme pronunciation score",
            "method": "wav2vec2 phoneme recognition (espeak inventory) + edit distance",
            "note": (
                "Acoustic phoneme recognition compared with dictionary phonemes using edit distance; a heuristic score, not a certified language assessment."
            ),
            "local_only": True,
            "model": self.model_name,
            "expected_text": expected,
            "expected_phonemes": " ".join(expected_tokens),
            "recognized_phonemes": " ".join(actual_tokens),
            "phoneme_distance": distance,
            "phoneme_accuracy": round(accuracy, 4),
            "score": int(round(accuracy * 100)),
        }


class DiarizeEngine:
    """Optional local acoustic speaker diarization: faster-whisper segments + ECAPA embeddings."""

    def __init__(self, settings: WorkerSettings) -> None:
        self.settings = settings
        self.device = settings.resolved_device()
        self.model_name = settings.diarize_model
        self._whisper: Any = None
        self._encoder: Any = None
        self._lock = threading.Lock()

    def available(self) -> bool:
        backend = str(getattr(self.settings, "diarize_backend", "speechbrain") or "none").strip().lower()
        if backend in {"", "none", "disabled"}:
            return False
        import importlib.util

        return (
            importlib.util.find_spec("faster_whisper") is not None
            and importlib.util.find_spec("speechbrain") is not None
            and importlib.util.find_spec("av") is not None
        )

    def _load(self) -> None:
        try:
            import torch
            from faster_whisper import WhisperModel
            from speechbrain.inference.speaker import EncoderClassifier
        except ImportError as exc:  # pragma: no cover - requires diarize extras
            raise EngineError("Diarization needs faster-whisper, speechbrain and av") from exc
        try:
            compute_type = self.settings.stt_compute_type or ("float16" if self.device.startswith("cuda") else "int8")
            self._whisper = WhisperModel(self.settings.stt_model, device=self.device, compute_type=compute_type)
            cache = self.settings.cache_dir or self.settings.hf_home or (Path.home() / ".cache" / "avatar-worker")
            cache = Path(cache)
            savedir = str(cache / "speechbrain-ecapa")
            run_opts = {"device": "cuda" if self.device.startswith("cuda") and torch.cuda.is_available() else "cpu"}
            self._encoder = EncoderClassifier.from_hparams(source=self.model_name, savedir=savedir, run_opts=run_opts)
        except Exception as exc:  # pragma: no cover - model download/runtime dependent
            raise EngineError(f"Failed to load diarization models: {exc.__class__.__name__}") from exc

    @staticmethod
    def _cluster(embeddings: list[Any], threshold: float = 0.72) -> list[int]:
        import numpy as np

        if not embeddings:
            return []
        vectors = [np.asarray(item, dtype=np.float32).reshape(-1) for item in embeddings]
        vectors = [vec / max(1e-6, float(np.linalg.norm(vec))) for vec in vectors]
        centroids: list[Any] = []
        labels: list[int] = []
        for vec in vectors:
            best_index = -1
            best_score = -1.0
            for index, centroid in enumerate(centroids):
                score = float(np.dot(vec, centroid))
                if score > best_score:
                    best_score = score
                    best_index = index
            if best_index >= 0 and best_score >= threshold:
                labels.append(best_index)
                count = labels.count(best_index)
                centroids[best_index] = (centroids[best_index] * (count - 1) + vec) / count
            else:
                labels.append(len(centroids))
                centroids.append(vec.copy())
        return labels

    def analyze(self, audio_bytes: bytes, suffix: str = ".wav") -> dict[str, Any]:
        if not self.available():
            raise EngineError("Diarization is not available on this worker")
        allowed = {".wav", ".mp3", ".m4a", ".ogg", ".flac", ".webm", ".mp4", ".aac"}
        safe_suffix = suffix.lower() if suffix.lower() in allowed else ".wav"
        with tempfile.NamedTemporaryFile(delete=False, suffix=safe_suffix) as handle:
            handle.write(audio_bytes)
            temp_path = Path(handle.name)
        try:
            import numpy as np
            import torch

            with self._lock:
                if self._whisper is None or self._encoder is None:
                    self._load()
                whisper = self._whisper
                encoder = self._encoder
                try:
                    samples = np.asarray(decode_audio_16k(temp_path), dtype=np.float32)
                    segments_iter, info = whisper.transcribe(
                        samples,
                        word_timestamps=False,
                        vad_filter=False,
                        condition_on_previous_text=False,
                    )
                    raw_segments = list(segments_iter)
                except Exception as exc:  # pragma: no cover - runtime dependent
                    raise EngineError(f"Diarization transcription failed: {exc.__class__.__name__}: {exc}") from exc
                turns: list[dict[str, Any]] = []
                embeddings: list[Any] = []
                for segment in raw_segments:
                    text = str(getattr(segment, "text", "") or "").strip()
                    if not text:
                        continue
                    start = float(getattr(segment, "start", 0.0) or 0.0)
                    end = float(getattr(segment, "end", start + 0.5) or start + 0.5)
                    start_idx = max(0, int(start * 16000))
                    end_idx = min(samples.shape[0], int(end * 16000))
                    chunk = samples[start_idx:end_idx]
                    if chunk.shape[0] < 8000:
                        chunk = np.pad(chunk, (0, 8000 - chunk.shape[0]))
                    wave = torch.from_numpy(chunk).float().unsqueeze(0)
                    try:
                        embedding = encoder.encode_batch(wave).squeeze().detach().cpu().numpy()
                    except Exception:
                        embedding = np.zeros(192, dtype=np.float32)
                    embedding = np.asarray(embedding, dtype=np.float32).reshape(-1)
                    norm = float(np.linalg.norm(embedding))
                    embeddings.append(embedding / max(1e-6, norm))
                    turns.append({"index": len(turns) + 1, "start_s": round(start, 2), "end_s": round(end, 2), "text": text})
            labels = self._cluster(embeddings)
            speakers: list[str] = []
            for turn, label in zip(turns, labels, strict=False):
                name = f"Speaker {label + 1}"
                turn["speaker"] = name
                if name not in speakers:
                    speakers.append(name)
            return {
                "label": "Local acoustic diarization (segments + speaker embeddings)",
                "method": "faster-whisper segments + speechbrain ECAPA embeddings + cosine clustering",
                "note": ("Acoustic speaker labels from local ECAPA embeddings clustered per transcript segment; may merge similar voices or split one voice."),
                "local_only": True,
                "model": f"{self.settings.stt_model} + {self.model_name}",
                "language": str(getattr(info, "language", "") or ""),
                "duration_s": round(float(samples.shape[0]) / 16000.0, 2),
                "speakers": speakers,
                "speaker_count": len(speakers),
                "turns": turns,
            }
        finally:
            temp_path.unlink(missing_ok=True)


class RestyleEngine:
    """Optional local AI video restyle: frame-wise diffusers img2img + ffmpeg encode."""

    def __init__(self, settings: WorkerSettings) -> None:
        self.settings = settings
        self.model_name = settings.image_model
        self._lock = threading.Lock()

    def available(self) -> bool:
        backend = str(getattr(self.settings, "restyle_backend", "diffusers") or "none").strip().lower()
        if backend in {"", "none", "disabled"}:
            return False
        import importlib.util

        if importlib.util.find_spec("diffusers") is None or importlib.util.find_spec("torch") is None:
            return False
        ffmpeg = str(getattr(self.settings, "ffmpeg_path", "") or "").strip() or os.environ.get("AVATAR_FFMPEG_PATH", "").strip() or shutil.which("ffmpeg")
        return bool(ffmpeg)

    def restyle(self, video_bytes: bytes, prompt: str, image_editor: Any, strength: float = 0.35, seed: int | None = None) -> bytes:
        if not self.available():
            raise EngineError("AI video restyle is not available on this worker")
        ffmpeg = _find_ffmpeg(self.settings)
        fps = max(2, min(12, int(getattr(self.settings, "restyle_fps", 8))))
        max_frames = max(4, int(getattr(self.settings, "restyle_max_frames", 72)))
        with tempfile.TemporaryDirectory(prefix="avatar-restyle-") as tmp:
            directory = Path(tmp)
            source = directory / "source.mp4"
            source.write_bytes(video_bytes)
            raw_dir = directory / "raw"
            out_dir = directory / "out"
            raw_dir.mkdir()
            out_dir.mkdir()
            _run_ffmpeg(
                [
                    ffmpeg,
                    "-y",
                    "-i",
                    str(source),
                    "-vf",
                    f"fps={fps},scale='min(512,iw)':-2",
                    "-frames:v",
                    str(max_frames),
                    str(raw_dir / "frame_%05d.png"),
                ]
            )
            frames = sorted(raw_dir.glob("frame_*.png"))
            if not frames:
                raise EngineError("No frames could be extracted from the video")
            for index, frame_path in enumerate(frames):
                edited = image_editor.edit(
                    frame_path.read_bytes(),
                    prompt,
                    strength=max(0.05, min(0.95, float(strength))),
                    seed=None if seed is None else int(seed) + index,
                )
                (out_dir / frame_path.name).write_bytes(edited)
            output = directory / "restyled.mp4"
            _run_ffmpeg(
                [
                    ffmpeg,
                    "-y",
                    "-framerate",
                    str(fps),
                    "-i",
                    str(out_dir / "frame_%05d.png"),
                    "-c:v",
                    "libx264",
                    "-pix_fmt",
                    "yuv420p",
                    "-movflags",
                    "+faststart",
                    str(output),
                ]
            )
            data = output.read_bytes()
        if len(data) < 100:
            raise EngineError("ffmpeg produced no restyled video")
        return data


class DressEngine:
    """Optional local try-on heuristic: rembg garment cutout overlay positioned by pose landmarks."""

    def __init__(self, settings: WorkerSettings) -> None:
        self.settings = settings
        self.model_name = "Local cutout overlay try-on + MediaPipe pose"
        self._session: Any = None
        self._pose: Any = None
        self._lock = threading.Lock()

    def available(self) -> bool:
        import importlib.util

        return (
            importlib.util.find_spec("rembg") is not None and importlib.util.find_spec("mediapipe") is not None and importlib.util.find_spec("PIL") is not None
        )

    def _get_pose(self) -> Any:
        if self._pose is not None:
            return self._pose
        from mediapipe.tasks import python as mp_python
        from mediapipe.tasks.python import vision

        cache = self.settings.cache_dir or self.settings.hf_home or (Path.home() / ".cache" / "avatar-worker")
        cache = Path(cache)
        if cache.name == "huggingface":
            cache = cache.parent / "avatar-worker"
        model_path = cache / "pose_landmarker_lite.task"
        if not model_path.is_file():
            raise EngineError("MediaPipe pose model is not downloaded")
        options = vision.PoseLandmarkerOptions(
            base_options=mp_python.BaseOptions(model_asset_path=str(model_path)),
            num_poses=1,
            running_mode=vision.RunningMode.IMAGE,
        )
        self._pose = vision.PoseLandmarker.create_from_options(options)
        return self._pose

    def try_on(self, person_bytes: bytes, garment_bytes: bytes) -> bytes:
        if not self.available():
            raise EngineError("Try-on is not available on this worker")
        from PIL import Image as PILImage

        try:
            with PILImage.open(io.BytesIO(person_bytes)) as source:
                person = source.convert("RGB")
            with PILImage.open(io.BytesIO(garment_bytes)) as source_g:
                garment_source = source_g.convert("RGBA")
        except Exception as exc:
            raise EngineError("Person or garment is not a readable image") from exc
        with self._lock:
            try:
                from rembg import new_session, remove

                if self._session is None:
                    self._session = new_session(str(getattr(self.settings, "cutout_model", "u2net") or "u2net"))
                garment = remove(garment_source, session=self._session)
            except Exception as exc:  # pragma: no cover - model runtime dependent
                raise EngineError(f"Garment cutout failed: {exc.__class__.__name__}") from exc
            if not isinstance(garment, PILImage.Image):
                raise EngineError("Garment cutout returned no image")
            garment = garment.convert("RGBA")
            bbox = garment.getbbox()
            if bbox is None:
                raise EngineError("Garment cutout is empty")
            garment = garment.crop(bbox)
        width, height = person.size
        max_side = max(width, height)
        top_left: tuple[float, float] | None = None
        torso_width = width * 0.55
        shoulder_y = height * 0.30
        try:
            import mediapipe as mp
            import numpy as np

            pose = self._get_pose()
            result = pose.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(np.asarray(person))))
            if result.pose_landmarks:
                landmarks = result.pose_landmarks[0]
                left = landmarks[11]
                right = landmarks[12]
                hip_left = landmarks[23]
                hip_right = landmarks[24]
                shoulder_span = abs(float(right.x) - float(left.x)) * width
                hip_span = abs(float(hip_right.x) - float(hip_left.x)) * width
                torso_width = max(shoulder_span, hip_span) * 1.45 if max(shoulder_span, hip_span) > 0 else torso_width
                shoulder_y = ((float(left.y) + float(right.y)) / 2.0) * height
                center_x = ((float(left.x) + float(right.x)) / 2.0) * width
                top_left = (center_x, shoulder_y)
        except Exception:
            top_left = None
        if torso_width < width * 0.2:
            torso_width = width * 0.55
        aspect = garment.height / max(1, garment.width)
        target_width = max(32, int(round(torso_width)))
        target_height = max(32, int(round(target_width * aspect)))
        max_height = int(max_side * 0.75)
        if target_height > max_height:
            scale = max_height / target_height
            target_height = max_height
            target_width = max(32, int(round(target_width * scale)))
        garment = garment.resize((target_width, target_height), PILImage.Resampling.LANCZOS)
        if top_left is None:
            paste_x = (width - target_width) // 2
            paste_y = int(height * 0.28)
        else:
            paste_x = int(round(top_left[0] - target_width / 2))
            paste_y = int(round(top_left[1] - target_height * 0.12))
        paste_x = max(0, min(width - target_width, paste_x))
        paste_y = max(0, min(height - target_height, paste_y))
        canvas = person.convert("RGBA")
        canvas.alpha_composite(garment, (paste_x, paste_y))
        buffer = io.BytesIO()
        canvas.convert("RGB").save(buffer, format="PNG")
        return buffer.getvalue()
