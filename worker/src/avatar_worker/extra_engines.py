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

    def detect_video(self, video_bytes: bytes) -> dict[str, Any]:
        if not self.available():
            raise EngineError("AI-image detector is not available on this worker")
        if not video_bytes:
            raise EngineError("Video is empty")
        ffmpeg = _find_ffmpeg(self.settings)
        with tempfile.TemporaryDirectory(prefix="avatar-verify-video-") as tmp:
            directory = Path(tmp)
            source = directory / "source.mp4"
            source.write_bytes(video_bytes)
            frames_dir = directory / "frames"
            frames_dir.mkdir()
            _run_ffmpeg(
                [
                    ffmpeg,
                    "-y",
                    "-i",
                    str(source),
                    "-vf",
                    "fps=1,scale='min(512,iw)':-2",
                    "-frames:v",
                    "3",
                    str(frames_dir / "frame_%05d.png"),
                ]
            )
            frames = sorted(frames_dir.glob("frame_*.png"))
            if not frames:
                raise EngineError("No frames could be extracted from the video")
            results = [self.detect(frame.read_bytes()) for frame in frames]
        probabilities = [float(item["ai_generated_probability"]) for item in results]
        average = sum(probabilities) / len(probabilities)
        peak = max(probabilities)
        verdict = "likely_ai_generated" if average >= 0.5 or peak >= 0.75 else "likely_human_made"
        return {
            "label": "Local AI-image detector (video frames)",
            "method": "transformers image-classification on sampled frames",
            "note": "Sampled video frames were classified locally by the AI-image classifier heuristic; it can be wrong and is not forensic proof.",
            "local_only": True,
            "model": self.model_name,
            "ai_generated_probability": round(average, 4),
            "max_frame_probability": round(peak, 4),
            "frames_analyzed": len(results),
            "frame_scores": [{"frame": index + 1, "ai_generated_probability": round(value, 4)} for index, value in enumerate(probabilities)],
            "verdict": verdict,
            "labels": results[0].get("labels", [])[:6],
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


COARSE_DIPHTHONGS: dict[str, str] = {
    "oʊ": "u",
    "əʊ": "u",
    "aʊ": "a",
    "aɪ": "a",
    "eɪ": "e",
    "ɔɪ": "u",
    "ɜr": "ə",
    "ɜː": "ə",
    "ər": "ə",
}
COARSE_PHONEMES: dict[str, str] = {
    "ɹ": "r",
    "ɡ": "g",
    "ɜ": "ə",
    "ɝ": "ə",
    "ɚ": "ə",
    "ʌ": "ə",
    "ɐ": "ə",
    "ɑ": "ə",
    "æ": "a",
    "a": "ə",
    "ɛ": "e",
    "ɪ": "i",
    "ʊ": "u",
    "o": "u",
    "ɔ": "u",
    "ɒ": "u",
    "ː": "",
    "ˑ": "",
}


def _normalise_phoneme_tokens(tokens: list[str]) -> list[str]:
    """Map phoneme tokens to coarse comparable IPA classes (vowel reduction + diphthong collapse)."""
    output: list[str] = []
    for token in tokens:
        cleaned = "".join(ch for ch in token.strip().lower() if ch not in "ˈˌ.")
        if not cleaned:
            continue
        if cleaned in COARSE_DIPHTHONGS:
            output.append(COARSE_DIPHTHONGS[cleaned])
            continue
        for char in cleaned:
            mapped = COARSE_PHONEMES.get(char, char)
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
            "method": "wav2vec2 phoneme recognition (espeak inventory) + coarse IPA edit distance",
            "note": (
                "Acoustic phoneme recognition compared with dictionary phonemes using coarse IPA vowel classes "
                "and edit distance; a heuristic score, not a certified language assessment."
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


class _MediaPipeWarpEngine:
    """Shared MediaPipe FaceLandmarker + OpenCV frame helpers for local expression/gaze warps."""

    def __init__(self, settings: WorkerSettings) -> None:
        self.settings = settings
        self.model_name = "MediaPipe FaceLandmarker + OpenCV warp"
        self._landmarker: Any = None
        self._lock = threading.Lock()

    def _deps_available(self) -> bool:
        import importlib.util

        if any(importlib.util.find_spec(name) is None for name in ("cv2", "numpy", "mediapipe", "PIL")):
            return False
        return bool(self._ffmpeg())

    def _ffmpeg(self) -> str | None:
        candidates = [
            str(getattr(self.settings, "ffmpeg_path", "") or "").strip(),
            os.environ.get("AVATAR_FFMPEG_PATH", "").strip(),
            shutil.which("ffmpeg") or "",
        ]
        for candidate in candidates:
            if candidate and (Path(candidate).is_file() or shutil.which(candidate)):
                return candidate
        return None

    def _asset_path(self, filename: str, url: str) -> Path:
        cache = self.settings.cache_dir or self.settings.hf_home or (Path.home() / ".cache" / "avatar-worker")
        cache = Path(cache)
        if cache.name == "huggingface":
            cache = cache.parent / "avatar-worker"
        cache.mkdir(parents=True, exist_ok=True)
        target = cache / filename
        if not target.is_file():
            import urllib.request

            temp = cache / f"{filename}.tmp"
            try:
                urllib.request.urlretrieve(url, temp)
                os.replace(temp, target)
            except Exception as exc:  # pragma: no cover - network dependent
                temp.unlink(missing_ok=True)
                raise EngineError(f"Could not download MediaPipe model {filename}: {exc.__class__.__name__}") from exc
        return target

    def _get_landmarker(self) -> Any:
        if self._landmarker is not None:
            return self._landmarker
        try:
            from mediapipe.tasks import python as mp_python
            from mediapipe.tasks.python import vision
        except ImportError as exc:  # pragma: no cover - requires mediapipe
            raise EngineError("Face landmark model is not installed (mediapipe)") from exc
        try:
            path = self._asset_path(
                "face_landmarker.task",
                self.settings.sense_face_model_url,
            )
            options = vision.FaceLandmarkerOptions(
                base_options=mp_python.BaseOptions(model_asset_path=str(path)),
                num_faces=1,
                running_mode=vision.RunningMode.IMAGE,
            )
            self._landmarker = vision.FaceLandmarker.create_from_options(options)
            return self._landmarker
        except Exception as exc:  # pragma: no cover - model runtime dependent
            raise EngineError(f"Failed to load MediaPipe face model: {exc.__class__.__name__}") from exc

    @staticmethod
    def _is_video(filename: str, media_type: str) -> bool:
        if (media_type or "").lower().startswith("video/"):
            return True
        return Path(filename or "").suffix.lower() in {".mp4", ".webm", ".mov"}

    def _extract_frames(self, video_bytes: bytes, fps: int, max_frames: int) -> tuple[list[Any], Path]:
        import numpy as np
        from PIL import Image as PILImage

        ffmpeg = self._ffmpeg()
        if not ffmpeg:
            raise EngineError("Local ffmpeg was not found for video processing")
        temp_dir = Path(tempfile.mkdtemp(prefix="avatar-warp-"))
        source = temp_dir / "source.mp4"
        source.write_bytes(video_bytes)
        frames_dir = temp_dir / "frames"
        frames_dir.mkdir()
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
                str(frames_dir / "frame_%05d.png"),
            ]
        )
        frames: list[Any] = []
        for frame_path in sorted(frames_dir.glob("frame_*.png")):
            with PILImage.open(frame_path) as image:
                frames.append(np.asarray(image.convert("RGB"), dtype=np.uint8).copy())
        if not frames:
            raise EngineError("No frames could be extracted from the video")
        return frames, temp_dir

    def _encode_frames(self, frames: list[Any], fps: int, temp_dir: Path, audio_bytes: bytes | None = None, audio_suffix: str = ".wav") -> bytes:
        from PIL import Image as PILImage

        ffmpeg = self._ffmpeg()
        if not ffmpeg:
            raise EngineError("Local ffmpeg was not found for video encoding")
        out_dir = temp_dir / "out"
        out_dir.mkdir(exist_ok=True)
        for index, frame in enumerate(frames):
            PILImage.fromarray(frame).save(out_dir / f"frame_{index:05d}.png")
        output = temp_dir / "output.mp4"
        command = [
            ffmpeg,
            "-y",
            "-framerate",
            str(fps),
            "-i",
            str(out_dir / "frame_%05d.png"),
        ]
        audio_path: Path | None = None
        if audio_bytes:
            audio_path = temp_dir / f"audio{audio_suffix}"
            audio_path.write_bytes(audio_bytes)
            command += ["-i", str(audio_path), "-c:a", "aac", "-b:a", "128k", "-shortest"]
        command += ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(output)]
        try:
            _run_ffmpeg(command)
        except EngineError:
            if not audio_bytes:
                raise
            # Retry without audio if muxing the supplied audio failed.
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
            raise EngineError("ffmpeg produced no output video")
        return data

    @staticmethod
    def _landmarks_for(landmarker: Any, frame: Any) -> Any:
        import mediapipe as mp

        result = landmarker.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=frame))
        if not result.face_landmarks:
            return None
        return result.face_landmarks[0]


class GestureEngine(_MediaPipeWarpEngine):
    """Local heuristic body-gesture animation: MediaPipe pose landmarks + arm warp + audio envelope."""

    def __init__(self, settings: WorkerSettings) -> None:
        super().__init__(settings)
        self.model_name = "Local landmark gesture warp (MediaPipe Pose + OpenCV)"
        self._pose: Any = None

    def available(self) -> bool:
        backend = str(getattr(self.settings, "gesture_backend", "heuristic") or "none").strip().lower()
        if backend in {"", "none", "off", "disabled"}:
            return False
        return self._deps_available()

    def _get_pose(self) -> Any:
        if self._pose is not None:
            return self._pose
        try:
            from mediapipe.tasks import python as mp_python
            from mediapipe.tasks.python import vision
        except ImportError as exc:  # pragma: no cover - requires mediapipe
            raise EngineError("Gesture animation needs mediapipe") from exc
        try:
            path = self._asset_path("pose_landmarker_lite.task", self.settings.sense_pose_model_url)
            options = vision.PoseLandmarkerOptions(
                base_options=mp_python.BaseOptions(model_asset_path=str(path)),
                num_poses=1,
                running_mode=vision.RunningMode.IMAGE,
            )
            self._pose = vision.PoseLandmarker.create_from_options(options)
            return self._pose
        except Exception as exc:  # pragma: no cover - model runtime dependent
            raise EngineError(f"Failed to load MediaPipe pose model: {exc.__class__.__name__}") from exc

    def _detect_pose(self, pose: Any, frame: Any) -> Any:
        import mediapipe as mp

        result = pose.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=frame))
        if not result.pose_landmarks:
            return None
        return result.pose_landmarks[0]

    @staticmethod
    def _audio_energy(audio_bytes: bytes, suffix: str, fps: int, frames: int) -> Any:
        import numpy as np

        allowed = {".wav", ".mp3", ".m4a", ".ogg", ".flac", ".webm", ".mp4", ".aac"}
        safe_suffix = suffix.lower() if suffix.lower() in allowed else ".webm"
        with tempfile.NamedTemporaryFile(delete=False, suffix=safe_suffix) as handle:
            handle.write(audio_bytes)
            temp_path = Path(handle.name)
        try:
            samples = np.asarray(decode_audio_16k(temp_path), dtype=np.float32)
        finally:
            temp_path.unlink(missing_ok=True)
        if samples.size == 0:
            return np.ones(frames, dtype=np.float32) * 0.5
        window = max(1, 16000 // max(1, fps))
        values = np.zeros(frames, dtype=np.float32)
        for index in range(frames):
            start = index * window
            end = min(samples.size, start + window)
            if end <= start:
                break
            chunk = samples[start:end]
            values[index] = float(np.sqrt(np.mean(chunk**2)))
        peak = float(np.max(values)) or 1.0
        return np.clip(values / peak, 0.0, 1.0)

    def animate(
        self,
        photo_bytes: bytes,
        audio_bytes: bytes | None = None,
        audio_suffix: str = ".wav",
    ) -> bytes:
        if not self.available():
            raise EngineError("Gesture animation is not available on this worker")
        import cv2
        import numpy as np
        from PIL import Image as PILImage

        fps = 12
        with self._lock:
            pose = self._get_pose()
            temp_dir = Path(tempfile.mkdtemp(prefix="avatar-gesture-"))
            try:
                try:
                    with PILImage.open(io.BytesIO(photo_bytes)) as source:
                        image = source.convert("RGB")
                except Exception as exc:
                    raise EngineError("Photo is not a readable image") from exc
                if max(image.size) > 512:
                    scale = 512 / max(image.size)
                    image = image.resize((max(1, int(image.width * scale)), max(1, int(image.height * scale))), PILImage.Resampling.LANCZOS)
                base = np.asarray(image, dtype=np.uint8).copy()
                height, width = base.shape[:2]
                landmarks = self._detect_pose(pose, base)
                if landmarks is None:
                    raise EngineError("No person pose was detected in the photo; gesture animation needs a visible upper body")
                if audio_bytes:
                    try:
                        with tempfile.NamedTemporaryFile(delete=False, suffix=".audio") as handle:
                            handle.write(audio_bytes)
                            audio_tmp = Path(handle.name)
                        samples = decode_audio_16k(audio_tmp)
                        audio_tmp.unlink(missing_ok=True)
                        duration = max(1.0, min(6.0, float(len(samples)) / 16000.0))
                    except Exception:
                        duration = 2.0
                    frame_count = max(fps, min(fps * 6, int(round(duration * fps))))
                else:
                    frame_count = fps * 2
                energy = self._audio_energy(audio_bytes, audio_suffix, fps, frame_count) if audio_bytes else np.ones(frame_count, dtype=np.float32) * 0.65

                def point(index: int) -> tuple[float, float, float]:
                    item = landmarks[index]
                    return float(item.x) * width, float(item.y) * height, float(getattr(item, "visibility", 0.0) or 0.0)

                shoulder_left, shoulder_right = point(11), point(12)
                elbow_left, elbow_right = point(13), point(14)
                wrist_left, wrist_right = point(15), point(16)
                hip_left, hip_right = point(23), point(24)
                hip_center = ((hip_left[0] + hip_right[0]) / 2.0, (hip_left[1] + hip_right[1]) / 2.0)
                # Choose the more visible arm for the main wave gesture.
                left_score = wrist_left[2] + elbow_left[2]
                right_score = wrist_right[2] + elbow_right[2]
                if right_score >= left_score:
                    shoulder, elbow, wrist = shoulder_right, elbow_right, wrist_right
                else:
                    shoulder, elbow, wrist = shoulder_left, elbow_left, wrist_left
                arm_length = max(12.0, ((wrist[0] - shoulder[0]) ** 2 + (wrist[1] - shoulder[1]) ** 2) ** 0.5) if wrist[2] > 0.05 else width * 0.25
                frames: list[Any] = []
                for index in range(frame_count):
                    phase = 2.0 * np.pi * index / max(1, frame_count)
                    energy_value = float(energy[min(index, len(energy) - 1)])
                    angle = 1.6 * float(np.sin(phase))
                    shift_x = width * 0.01 * float(np.sin(phase))
                    shift_y = height * 0.006 * float(np.sin(phase * 2)) * (0.4 + 0.6 * energy_value)
                    matrix = cv2.getRotationMatrix2D(hip_center, angle, 1.01)
                    matrix[0, 2] += shift_x
                    matrix[1, 2] += shift_y
                    frame = cv2.warpAffine(base, matrix, (width, height), borderMode=cv2.BORDER_REFLECT)
                    yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
                    map_x = xx.copy()
                    map_y = yy.copy()
                    amplitude = arm_length * (0.10 + 0.16 * energy_value)
                    wave_x = amplitude * float(np.sin(phase * 2.0)) * 1.3
                    wave_y = amplitude * float(np.sin(phase * 2.0 + np.pi / 2.0)) * 0.8
                    for joint, factor_x, factor_y in ((wrist, 1.0, 1.0), (elbow, 0.5, 0.45)):
                        if joint[2] <= 0.05:
                            continue
                        radius = max(10.0, arm_length * (0.34 if joint is wrist else 0.28))
                        weight = np.exp(-(((xx - joint[0]) / radius) ** 2) - (((yy - joint[1]) / radius) ** 2))
                        map_x -= wave_x * factor_x * weight
                        map_y -= wave_y * factor_y * weight
                    frame = cv2.remap(frame, map_x, map_y, interpolation=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
                    frames.append(frame)
                return self._encode_frames(frames, fps, temp_dir, audio_bytes=audio_bytes, audio_suffix=audio_suffix)
            finally:
                shutil.rmtree(temp_dir, ignore_errors=True)


class ExpressEngine(_MediaPipeWarpEngine):
    """Local heuristic expression animation: MediaPipe landmarks + OpenCV mouth/eye warp + audio envelope."""

    def __init__(self, settings: WorkerSettings) -> None:
        super().__init__(settings)
        self.model_name = "Local landmark expression warp (MediaPipe + OpenCV)"

    def available(self) -> bool:
        backend = str(getattr(self.settings, "express_backend", "heuristic") or "none").strip().lower()
        if backend in {"", "none", "off", "disabled"}:
            return False
        return self._deps_available()

    def _preset(self, prompt: str) -> tuple[float, float]:
        lowered = (prompt or "").lower()
        if any(word in lowered for word in ("smile", "happy", "laugh", "joy", "grin")):
            return 0.95, 0.35
        if any(word in lowered for word in ("surprise", "wow", "shock", "amazed")):
            return 0.25, 0.75
        if any(word in lowered for word in ("angry", "frown", "mad", "annoyed")):
            return -0.45, 0.15
        if any(word in lowered for word in ("sad", "sorry", "cry")):
            return -0.55, 0.05
        return 0.35, 0.25

    def _audio_envelope(self, audio_bytes: bytes, suffix: str, fps: int, frame_count: int) -> Any:
        import numpy as np

        allowed = {".wav", ".mp3", ".m4a", ".ogg", ".flac", ".webm", ".mp4", ".aac"}
        safe_suffix = suffix.lower() if suffix.lower() in allowed else ".webm"
        with tempfile.NamedTemporaryFile(delete=False, suffix=safe_suffix) as handle:
            handle.write(audio_bytes)
            temp_path = Path(handle.name)
        try:
            samples = np.asarray(decode_audio_16k(temp_path), dtype=np.float32)
        finally:
            temp_path.unlink(missing_ok=True)
        if samples.size == 0:
            return np.zeros(frame_count, dtype=np.float32)
        rate = 16000
        window = max(1, rate // max(1, fps))
        values = np.zeros(frame_count, dtype=np.float32)
        for index in range(frame_count):
            start = index * window
            end = min(samples.size, start + window)
            if end <= start:
                break
            chunk = samples[start:end]
            values[index] = float(np.sqrt(np.mean(chunk**2)))
        peak = float(np.max(values)) or 1.0
        return np.clip(values / peak, 0.0, 1.0)

    def animate(
        self,
        media_bytes: bytes,
        is_video: bool,
        prompt: str = "",
        audio_bytes: bytes | None = None,
        audio_suffix: str = ".wav",
    ) -> bytes:
        if not self.available():
            raise EngineError("Expression animation is not available on this worker")
        import cv2
        import numpy as np
        from PIL import Image as PILImage

        smile_base, static_open = self._preset(prompt)
        fps = 12
        with self._lock:
            landmarker = self._get_landmarker()
            temp_dir = Path(tempfile.mkdtemp(prefix="avatar-express-"))
            try:
                if is_video:
                    source_frames, video_dir = self._extract_frames(media_bytes, fps, 72)
                    temp_dir = video_dir
                    work_frames = [frame for frame in source_frames]
                else:
                    try:
                        with PILImage.open(io.BytesIO(media_bytes)) as source:
                            image = source.convert("RGB")
                    except Exception as exc:
                        raise EngineError("Media is not a readable image") from exc
                    if max(image.size) > 512:
                        scale = 512 / max(image.size)
                        image = image.resize((max(1, int(image.width * scale)), max(1, int(image.height * scale))), PILImage.Resampling.LANCZOS)
                    work_frames = [np.asarray(image, dtype=np.uint8).copy()]
                frame_count = max(1, len(work_frames))
                if is_video:
                    durations = max(1, min(72, frame_count))
                elif audio_bytes:
                    envelope_est = self._audio_envelope(audio_bytes, audio_suffix, fps, 72)
                    active = int(np.count_nonzero(envelope_est > 0.02))
                    durations = max(fps, min(72, active)) if active else fps * 2
                else:
                    durations = fps * 2
                if audio_bytes:
                    envelope = self._audio_envelope(audio_bytes, audio_suffix, fps, durations)
                else:
                    envelope = np.array([max(0.0, 0.45 + 0.4 * np.sin((i / max(1, durations - 1)) * np.pi * 4)) for i in range(durations)], dtype=np.float32)
                output_frames: list[Any] = []
                for index in range(durations):
                    base = work_frames[index] if is_video else work_frames[0]
                    height, width = base.shape[:2]
                    landmarks = self._landmarks_for(landmarker, base)
                    if landmarks is None:
                        raise EngineError("No face was detected in the media; expression animation needs a visible face")

                    def point(
                        position: int,
                        current_landmarks: Any = landmarks,
                        frame_width: int = width,
                        frame_height: int = height,
                    ) -> tuple[float, float]:
                        item = current_landmarks[position]
                        return float(item.x) * frame_width, float(item.y) * frame_height

                    upper = point(13)
                    lower = point(14)
                    left_corner = point(61)
                    right_corner = point(291)
                    chin = point(152)
                    mouth_center = ((left_corner[0] + right_corner[0]) / 2.0, (upper[1] + lower[1]) / 2.0)
                    mouth_width = max(4.0, abs(right_corner[0] - left_corner[0]))
                    mouth_height = max(4.0, abs(chin[1] - upper[1]))
                    open_amount = float(np.clip(0.25 * static_open + 0.85 * envelope[min(index, len(envelope) - 1)] * (0.65 + 0.35 * static_open), 0.0, 1.0))
                    if static_open >= 0.6:
                        open_amount = float(np.clip(max(open_amount, 0.55 + 0.25 * np.sin(index * 0.8)), 0.0, 1.0))
                    smile = smile_base
                    blink_cycle = index % max(1, fps * 3)
                    blink = 1.0 if blink_cycle == 0 else (0.6 if blink_cycle == 1 else 0.0)

                    yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
                    map_x = xx.copy()
                    map_y = yy.copy()
                    # Jaw/mouth opening: sample from above inside a soft ellipse so the mouth region shifts down.
                    rx = max(6.0, mouth_width * 0.62)
                    ry = max(6.0, mouth_height * 0.55)
                    mouth_weight = np.exp(-(((xx - mouth_center[0]) / rx) ** 2) - (((yy - mouth_center[1]) / ry) ** 2))
                    down_shift = open_amount * mouth_height * 0.22 * mouth_weight
                    map_y -= down_shift
                    # Smile/frown: move mouth corners outward horizontally and slightly vertically.
                    for corner, sign in ((left_corner, -1.0), (right_corner, 1.0)):
                        corner_rx = max(5.0, mouth_width * 0.22)
                        corner_ry = max(5.0, mouth_width * 0.2)
                        weight = np.exp(-(((xx - corner[0]) / corner_rx) ** 2) - (((yy - corner[1]) / corner_ry) ** 2))
                        map_x -= weight * sign * mouth_width * 0.09 * smile
                        map_y -= weight * abs(smile) * mouth_width * 0.05 * (1.0 if smile >= 0 else -0.6)
                    # Blink: compress eye region vertically toward the eye line.
                    if blink > 0:
                        for eye_ids in ((33, 133), (362, 263)):
                            eye_a = point(eye_ids[0])
                            eye_b = point(eye_ids[1])
                            eye_center = ((eye_a[0] + eye_b[0]) / 2.0, (eye_a[1] + eye_b[1]) / 2.0)
                            eye_width = max(5.0, ((eye_a[0] - eye_b[0]) ** 2 + (eye_a[1] - eye_b[1]) ** 2) ** 0.5)
                            erx = max(5.0, eye_width * 0.55)
                            ery = max(4.0, eye_width * 0.42)
                            weight = np.exp(-(((xx - eye_center[0]) / erx) ** 2) - (((yy - eye_center[1]) / ery) ** 2))
                            map_y += (yy - eye_center[1]) * (0.95 * blink * weight)
                    warped = cv2.remap(base, map_x, map_y, interpolation=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
                    output_frames.append(warped)
                if not is_video:
                    # Return a short MP4 clip for both images and videos so the UI has one result type.
                    pass
                return self._encode_frames(
                    output_frames, fps, temp_dir, audio_bytes=audio_bytes if (audio_bytes and not is_video) else None, audio_suffix=audio_suffix
                )
            finally:
                shutil.rmtree(temp_dir, ignore_errors=True)


class GazeEngine(_MediaPipeWarpEngine):
    """Local geometric gaze adjustment heuristic: shift the iris region toward the camera/direction."""

    def __init__(self, settings: WorkerSettings) -> None:
        super().__init__(settings)
        self.model_name = "Local geometric gaze warp (MediaPipe iris + OpenCV)"

    def available(self) -> bool:
        backend = str(getattr(self.settings, "gaze_backend", "heuristic") or "none").strip().lower()
        if backend in {"", "none", "off", "disabled"}:
            return False
        return self._deps_available()

    @staticmethod
    def _target_offset(direction: str) -> tuple[float, float]:
        direction = (direction or "center").strip().lower()
        return {
            "center": (0.0, 0.0),
            "camera": (0.0, 0.0),
            "left": (-0.22, 0.0),
            "right": (0.22, 0.0),
            "up": (0.0, -0.16),
            "down": (0.0, 0.16),
        }.get(direction, (0.0, 0.0))

    def _warp_frame(self, cv2: Any, np: Any, frame: Any, landmarker: Any, target_x: float, target_y: float) -> tuple[Any, bool]:
        height, width = frame.shape[:2]
        landmarks = self._landmarks_for(landmarker, frame)
        if landmarks is None:
            raise EngineError("No face was detected in the media; gaze adjustment needs a visible face")

        def point(position: int) -> tuple[float, float]:
            item = landmarks[position]
            return float(item.x) * width, float(item.y) * height

        yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
        map_x = xx.copy()
        map_y = yy.copy()
        moved = False
        for outer_id, inner_id, iris_id in ((33, 133, 468), (362, 263, 473)):
            outer = point(outer_id)
            inner = point(inner_id)
            iris = point(iris_id)
            eye_center = ((outer[0] + inner[0]) / 2.0, (outer[1] + inner[1]) / 2.0)
            eye_width = max(5.0, ((outer[0] - inner[0]) ** 2 + (outer[1] - inner[1]) ** 2) ** 0.5)
            half = eye_width / 2.0
            current_x = (iris[0] - eye_center[0]) / max(1.0, half)
            current_y = (iris[1] - eye_center[1]) / max(1.0, half)
            shift_x = float(np.clip((target_x - current_x) * half * 0.8, -eye_width * 0.16, eye_width * 0.16))
            shift_y = float(np.clip((target_y - current_y) * half * 0.8, -eye_width * 0.12, eye_width * 0.12))
            if abs(shift_x) < 0.5 and abs(shift_y) < 0.5:
                continue
            moved = True
            radius = max(6.0, eye_width * 0.52)
            weight = np.exp(-(((xx - iris[0]) / radius) ** 2) - (((yy - iris[1]) / radius) ** 2))
            map_x -= shift_x * weight
            map_y -= shift_y * weight
        if not moved:
            return frame, False
        warped = cv2.remap(frame, map_x, map_y, interpolation=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        return warped, True

    def adjust(self, media_bytes: bytes, is_video: bool, direction: str = "center") -> tuple[bytes, str]:
        if not self.available():
            raise EngineError("Gaze adjustment is not available on this worker")
        import cv2
        import numpy as np
        from PIL import Image as PILImage

        target_x, target_y = self._target_offset(direction)
        fps = 12
        with self._lock:
            landmarker = self._get_landmarker()
            temp_dir = Path(tempfile.mkdtemp(prefix="avatar-gaze-"))
            try:
                if is_video:
                    frames, video_dir = self._extract_frames(media_bytes, fps, 72)
                    temp_dir = video_dir
                    output = [self._warp_frame(cv2, np, frame, landmarker, target_x, target_y)[0] for frame in frames]
                    data = self._encode_frames(output, fps, temp_dir)
                    return data, "video/mp4"
                try:
                    with PILImage.open(io.BytesIO(media_bytes)) as source:
                        image = source.convert("RGB")
                except Exception as exc:
                    raise EngineError("Media is not a readable picture") from exc
                if max(image.size) > 1024:
                    scale = 1024 / max(image.size)
                    image = image.resize((max(1, int(image.width * scale)), max(1, int(image.height * scale))), PILImage.Resampling.LANCZOS)
                frame = np.asarray(image, dtype=np.uint8).copy()
                warped, _moved = self._warp_frame(cv2, np, frame, landmarker, target_x, target_y)
                buffer = io.BytesIO()
                PILImage.fromarray(warped).save(buffer, format="PNG")
                return buffer.getvalue(), "image/png"
            finally:
                shutil.rmtree(temp_dir, ignore_errors=True)


class CaptureEngine:
    """Local depth-based point-cloud reconstruction heuristic (Depth Anything V2 + trimesh GLB)."""

    def __init__(self, settings: WorkerSettings) -> None:
        self.settings = settings
        self.device = settings.resolved_device()
        self.model_name = settings.capture_model
        self._pipe: Any = None
        self._lock = threading.Lock()

    def available(self) -> bool:
        backend = str(getattr(self.settings, "capture_backend", "depth") or "none").strip().lower()
        if backend in {"", "none", "disabled"} or not self.model_name.strip():
            return False
        import importlib.util

        return all(importlib.util.find_spec(name) is not None for name in ("transformers", "torch", "trimesh", "numpy", "PIL"))

    def _get_pipe(self) -> Any:
        if self._pipe is not None:
            return self._pipe
        try:
            from transformers import pipeline
        except ImportError as exc:  # pragma: no cover - requires transformers
            raise EngineError("Capture reconstruction needs transformers and torch") from exc
        try:
            device = 0 if self.device.startswith("cuda") else -1
            self._pipe = pipeline("depth-estimation", model=self.model_name, device=device)
            return self._pipe
        except Exception as exc:  # pragma: no cover - model runtime dependent
            raise EngineError(f"Failed to load depth model: {exc.__class__.__name__}") from exc

    def _colmap_reconstruct(self, photos: list[bytes]) -> tuple[bytes, int] | None:
        """Try a sparse COLMAP SfM reconstruction via pycolmap; return None when SfM cannot register."""
        if len(photos) < 2:
            return None
        try:
            import numpy as np
            import pycolmap
            import trimesh
            from PIL import Image as PILImage
        except Exception:
            return None
        temp_dir = Path(tempfile.mkdtemp(prefix="avatar-capture-colmap-"))
        try:
            image_dir = temp_dir / "images"
            sparse_dir = temp_dir / "sparse"
            image_dir.mkdir()
            sparse_dir.mkdir()
            for index, data in enumerate(photos):
                try:
                    with PILImage.open(io.BytesIO(data)) as source:
                        source.convert("RGB").save(image_dir / f"image_{index + 1:02d}.jpg", format="JPEG", quality=92)
                except Exception:
                    return None
            database = temp_dir / "database.db"
            pycolmap.extract_features(database, image_dir, camera_mode=pycolmap.CameraMode.SINGLE, device=pycolmap.Device.cpu)
            pycolmap.match_exhaustive(database, device=pycolmap.Device.cpu)
            maps = pycolmap.incremental_mapping(database, image_dir, sparse_dir)
            best: Any = None
            for reconstruction in maps.values():
                try:
                    if reconstruction.num_reg_images() < 2 or reconstruction.num_points3D() < 50:
                        continue
                    if best is None or reconstruction.num_points3D() > best.num_points3D():
                        best = reconstruction
                except Exception:
                    continue
            if best is None:
                return None
            points: list[list[float]] = []
            colors: list[list[int]] = []
            for point in best.points3D.values():
                xyz = getattr(point, "xyz", None)
                rgb = getattr(point, "color", None)
                if xyz is None or rgb is None:
                    continue
                points.append([float(xyz[0]), float(xyz[1]), float(xyz[2])])
                colors.append([int(rgb[0]), int(rgb[1]), int(rgb[2]), 255])
            if len(points) < 50:
                return None
            cloud = trimesh.PointCloud(vertices=np.asarray(points, dtype=np.float32), colors=np.asarray(colors, dtype=np.uint8))
            exported = cloud.export(file_type="glb")
            data = exported if isinstance(exported, bytes) else str(exported).encode("utf-8")
            if len(data) < 32:
                return None
            return data, len(points)
        except Exception:
            return None
        finally:
            shutil.rmtree(temp_dir, ignore_errors=True)

    def reconstruct(self, photos: list[bytes]) -> tuple[bytes, int, str]:
        if not self.available():
            raise EngineError("3D reconstruction is not available on this worker")
        if not photos:
            raise EngineError("Upload at least one photo for reconstruction")
        if len(photos) > 6:
            raise EngineError("Upload up to 6 photos for reconstruction")
        colmap_result = self._colmap_reconstruct(photos)
        if colmap_result is not None:
            return colmap_result[0], colmap_result[1], "colmap-sfm"
        import numpy as np
        import trimesh
        from PIL import Image as PILImage

        all_points: list[Any] = []
        all_colors: list[Any] = []
        size = 192
        stride = 2
        with self._lock:
            pipe = self._get_pipe()
            count = len(photos)
            for index, photo_bytes in enumerate(photos):
                try:
                    with PILImage.open(io.BytesIO(photo_bytes)) as source:
                        image = source.convert("RGB").resize((size, size), PILImage.Resampling.LANCZOS)
                except Exception as exc:
                    raise EngineError(f"Photo {index + 1} is not a readable image") from exc
                try:
                    result = pipe(image)
                except Exception as exc:  # pragma: no cover - runtime dependent
                    raise EngineError(f"Depth estimation failed: {exc.__class__.__name__}") from exc
                depth_image = result.get("depth") if isinstance(result, dict) else None
                if depth_image is None:
                    raise EngineError("Depth model returned no depth map")
                if not isinstance(depth_image, PILImage.Image):
                    depth_image = PILImage.fromarray(np.asarray(depth_image, dtype=np.float32))
                depth_image = depth_image.convert("L")
                if depth_image.size != (size, size):
                    depth_image = depth_image.resize((size, size), PILImage.Resampling.BILINEAR)
                depth = np.asarray(depth_image, dtype=np.float32) / 255.0
                rgb = np.asarray(image, dtype=np.float32) / 255.0
                depth = depth[::stride, ::stride]
                rgb = rgb[::stride, ::stride]
                height, width = depth.shape
                yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
                x = (xx / max(1, width - 1) - 0.5) * 0.9
                y = (0.5 - yy / max(1, height - 1)) * 0.9
                z = (depth - 0.5) * 0.55
                angle = (2.0 * np.pi * index / count) if count > 1 else 0.0
                cos_a, sin_a = float(np.cos(angle)), float(np.sin(angle))
                rotated_x = x * cos_a + z * sin_a
                rotated_z = -x * sin_a + z * cos_a
                points = np.stack([rotated_x, y, rotated_z], axis=-1).reshape(-1, 3)
                flat_rgb = rgb.reshape(-1, 3)
                alpha = np.ones((flat_rgb.shape[0], 1), dtype=np.float32)
                rgba = np.concatenate([flat_rgb, alpha], axis=1)
                all_points.append(points.astype(np.float32))
                all_colors.append((rgba * 255.0).clip(0, 255).astype(np.uint8))
        vertices = np.concatenate(all_points, axis=0)
        colors = np.concatenate(all_colors, axis=0)
        cloud = trimesh.PointCloud(vertices=vertices, colors=colors)
        exported = cloud.export(file_type="glb")
        data = exported if isinstance(exported, bytes) else str(exported).encode("utf-8")
        if len(data) < 32:
            raise EngineError("GLB export returned no point cloud data")
        return data, int(vertices.shape[0]), "depth-cloud"


class Avatar3DEngine(_MediaPipeWarpEngine):
    """Local 2.5D avatar animation heuristic (portrait head sway + periodic blink -> MP4)."""

    def __init__(self, settings: WorkerSettings) -> None:
        super().__init__(settings)
        self.model_name = "Local 2.5D avatar animation (landmark warp heuristic)"

    def available(self) -> bool:
        backend = str(getattr(self.settings, "avatar3d_backend", "heuristic") or "none").strip().lower()
        if backend in {"", "none", "off", "disabled"}:
            return False
        return self._deps_available()

    def animate(self, image_bytes: bytes, prompt: str = "") -> bytes:
        if not self.available():
            raise EngineError("Avatar 3D animation is not available on this worker")
        import cv2
        import numpy as np
        from PIL import Image as PILImage

        del prompt
        fps = 12
        frame_count = 30
        with self._lock:
            landmarker = self._get_landmarker()
            temp_dir = Path(tempfile.mkdtemp(prefix="avatar-3d-"))
            try:
                try:
                    with PILImage.open(io.BytesIO(image_bytes)) as source:
                        image = source.convert("RGB")
                except Exception as exc:
                    raise EngineError("Portrait is not a readable image") from exc
                if max(image.size) > 512:
                    scale = 512 / max(image.size)
                    image = image.resize((max(1, int(image.width * scale)), max(1, int(image.height * scale))), PILImage.Resampling.LANCZOS)
                base = np.asarray(image, dtype=np.uint8).copy()
                height, width = base.shape[:2]
                landmarks = self._landmarks_for(landmarker, base)
                if landmarks is None:
                    raise EngineError("No face was detected in the portrait; avatar animation needs a visible face")

                def point(position: int) -> tuple[float, float]:
                    item = landmarks[position]
                    return float(item.x) * width, float(item.y) * height

                nose = point(1)
                face_center = (nose[0], nose[1])
                eye_a = point(33)
                eye_b = point(263)
                eye_span = max(4.0, abs(eye_b[0] - eye_a[0]))
                frames: list[Any] = []
                for index in range(frame_count):
                    phase = 2.0 * np.pi * index / frame_count
                    angle = 2.4 * float(np.sin(phase))
                    shift_x = width * 0.014 * float(np.sin(phase))
                    shift_y = height * 0.008 * float(np.sin(phase * 2))
                    matrix = cv2.getRotationMatrix2D(face_center, angle, 1.02)
                    matrix[0, 2] += shift_x
                    matrix[1, 2] += shift_y
                    frame = cv2.warpAffine(base, matrix, (width, height), borderMode=cv2.BORDER_REFLECT)
                    blink_cycle = index % 30
                    if blink_cycle in (0, 1):
                        blink = 1.0 if blink_cycle == 0 else 0.55
                        yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
                        map_x = xx.copy()
                        map_y = yy.copy()
                        for eye_center in (eye_a, eye_b):
                            rx = max(4.0, eye_span * 0.22)
                            ry = max(3.0, eye_span * 0.14)
                            weight = np.exp(-(((xx - eye_center[0]) / rx) ** 2) - (((yy - eye_center[1]) / ry) ** 2))
                            map_y += (yy - eye_center[1]) * (0.85 * blink * weight)
                        frame = cv2.remap(frame, map_x, map_y, interpolation=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
                    frames.append(frame)
                return self._encode_frames(frames, fps, temp_dir)
            finally:
                shutil.rmtree(temp_dir, ignore_errors=True)


class OmniEngine:
    """Local Qwen2.5-Omni turn-based multimodal replies (text/audio in, text out)."""

    def __init__(self, settings: WorkerSettings) -> None:
        self.settings = settings
        self.device = settings.resolved_device()
        self.model_name = settings.omni_model
        self._processor: Any = None
        self._model: Any = None
        self._lock = threading.Lock()

    def available(self) -> bool:
        backend = str(getattr(self.settings, "omni_backend", "qwen25_omni") or "none").strip().lower()
        if backend in {"", "none", "off", "disabled"} or not self.model_name.strip():
            return False
        import importlib.util

        return all(importlib.util.find_spec(name) is not None for name in ("transformers", "torch", "torchvision"))

    def load(self) -> None:
        try:
            import torch
            from transformers import Qwen2_5OmniForConditionalGeneration, Qwen2_5OmniProcessor
        except ImportError as exc:  # pragma: no cover - requires omni extras
            raise EngineError("Omni needs transformers, torch, torchvision and qwen-omni-utils") from exc
        try:
            processor_cls: Any = Qwen2_5OmniProcessor
            model_cls: Any = Qwen2_5OmniForConditionalGeneration
            self._processor = processor_cls.from_pretrained(self.model_name)
            dtype = torch.float16 if self.device.startswith("cuda") else torch.float32
            kwargs: dict[str, Any] = {"torch_dtype": dtype}
            if self.device.startswith("cuda"):
                kwargs["device_map"] = "cuda:0"
            model = model_cls.from_pretrained(self.model_name, **kwargs)
            if not self.device.startswith("cuda"):
                model.to("cpu")
            model.eval()
            self._model = model
        except Exception as exc:  # pragma: no cover - model runtime dependent
            raise EngineError(f"Failed to load Omni model: {exc.__class__.__name__}") from exc

    def respond(
        self,
        text: str = "",
        audio_bytes: bytes | None = None,
        audio_suffix: str = ".wav",
        system_prompt: str = "",
    ) -> dict[str, Any]:
        if not self.available():
            raise EngineError("Turn-based Omni is not available on this worker")
        cleaned = " ".join(str(text or "").split())
        if not cleaned and not audio_bytes:
            raise EngineError("Text or audio is required")
        temp_audio: Path | None = None
        try:
            content: list[dict[str, Any]] = []
            if cleaned:
                content.append({"type": "text", "text": cleaned[:4000]})
            if audio_bytes:
                allowed = {".wav", ".mp3", ".m4a", ".ogg", ".flac", ".webm", ".mp4", ".aac"}
                safe_suffix = audio_suffix.lower() if audio_suffix.lower() in allowed else ".wav"
                with tempfile.NamedTemporaryFile(delete=False, suffix=safe_suffix) as handle:
                    handle.write(audio_bytes)
                    temp_audio = Path(handle.name)
                content.append({"type": "audio", "audio": str(temp_audio)})
            if not content:
                content.append({"type": "text", "text": cleaned or "Say hello."})
            system_text = system_prompt.strip() or "You are Qwen, a helpful voice avatar. Keep replies concise and natural for spoken conversation."
            conversation: list[dict[str, Any]] = [
                {"role": "system", "content": [{"type": "text", "text": system_text}]},
                {"role": "user", "content": content},
            ]
            with self._lock:
                if self._model is None:
                    self.load()
                try:
                    import torch

                    processor = self._processor
                    model = self._model
                    audios = None
                    images = None
                    videos = None
                    if audio_bytes:
                        try:
                            from qwen_omni_utils import process_mm_info
                        except ImportError as exc:
                            raise EngineError("Audio Omni input needs the qwen-omni-utils package") from exc
                        audios, images, videos = process_mm_info(conversation, use_audio_in_video=False)
                    prompt = processor.apply_chat_template(conversation, add_generation_prompt=True, tokenize=False)
                    if audio_bytes:
                        inputs = processor(text=prompt, audio=audios, images=images, videos=videos, return_tensors="pt", padding=True)
                        use_audio = True
                    else:
                        inputs = processor(text=prompt, return_tensors="pt", padding=True)
                        use_audio = False
                    inputs = inputs.to(self.device)
                    with torch.inference_mode():
                        generated = (
                            model.generate(**inputs, return_audio=False, use_audio_in_video=use_audio)
                            if use_audio
                            else model.generate(**inputs, return_audio=False)
                        )
                    sequence = generated[0] if hasattr(generated, "ndim") and generated.ndim > 1 else generated
                    input_length = inputs["input_ids"].shape[1] if "input_ids" in inputs else 0
                    new_tokens = sequence[input_length:] if len(sequence) > input_length else sequence
                    if hasattr(new_tokens, "tolist"):
                        new_tokens = new_tokens.tolist()
                    decoded = processor.batch_decode([new_tokens], skip_special_tokens=True, clean_up_tokenization_spaces=False)
                    reply = str(decoded[0] if decoded else "").strip()
                    if not reply:
                        raise EngineError("Omni model returned an empty reply")
                except EngineError:
                    raise
                except Exception as exc:  # pragma: no cover - runtime dependent
                    raise EngineError(f"Omni reply failed: {exc.__class__.__name__}") from exc
        finally:
            if temp_audio is not None:
                temp_audio.unlink(missing_ok=True)
        return {
            "reply": reply,
            "text": reply,
            "label": "AI-generated",
            "generator": "worker-model",
            "model": self.model_name,
            "mode": "turn-based-omni",
            "streaming": False,
            "local_only": True,
            "note": "Local Qwen2.5-Omni reply in turn-based mode (audio/text understanding; not full-duplex streaming).",
        }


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


def extract_pose_sequence(settings: WorkerSettings, video_bytes: bytes, fps: int = 4, max_frames: int = 48) -> list[list[dict[str, float]]]:
    """Extract MediaPipe Pose landmarks across locally sampled video frames."""
    import tempfile as _tempfile

    from avatar_worker.extra_engines import _find_ffmpeg, _run_ffmpeg

    if not video_bytes:
        raise EngineError("Video is empty")
    ffmpeg = _find_ffmpeg(settings)
    with _tempfile.TemporaryDirectory(prefix="avatar-pose-video-") as tmp:
        directory = Path(tmp)
        source = directory / "source.mp4"
        source.write_bytes(video_bytes)
        frames_dir = directory / "frames"
        frames_dir.mkdir()
        _run_ffmpeg(
            [ffmpeg, "-y", "-i", str(source), "-vf", f"fps={fps},scale='min(512,iw)':-2", "-frames:v", str(max_frames), str(frames_dir / "frame_%05d.png")]
        )
        frame_paths = sorted(frames_dir.glob("frame_*.png"))
        if not frame_paths:
            raise EngineError("No frames could be extracted from the video")
        import cv2

        engine = GestureEngine(settings)
        with engine._lock:
            pose = engine._get_pose()
            sequence: list[list[dict[str, float]]] = []
            for path in frame_paths:
                bgr = cv2.imread(str(path))
                if bgr is None:
                    sequence.append([])
                    continue
                rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
                landmarks = engine._detect_pose(pose, rgb)
                if landmarks is None:
                    sequence.append([])
                    continue
                sequence.append(
                    [
                        {
                            "x": round(float(item.x), 4),
                            "y": round(float(item.y), 4),
                            "z": round(float(item.z), 4),
                            "v": round(float(getattr(item, "visibility", 0.0) or 0.0), 3),
                        }
                        for item in landmarks
                    ]
                )
    if not sequence or not any(sequence):
        raise EngineError("No person pose was detected in the reference video")
    return sequence


def stitch_panorama(photos: list[bytes]) -> bytes:
    """Stitch 2-8 overlapping photos into a 2:1 equirectangular-style PNG using OpenCV Stitcher."""
    if not photos:
        raise EngineError("Upload at least two photos to stitch a panorama")
    if len(photos) > 8:
        raise EngineError("Upload up to 8 photos for stitching")
    try:
        import cv2
        import numpy as np
        from PIL import Image as PILImage
    except Exception as exc:
        raise EngineError("Panorama stitching needs opencv and numpy") from exc
    arrays: list[Any] = []
    for data in photos:
        try:
            with PILImage.open(io.BytesIO(data)) as source:
                image = source.convert("RGB")
        except Exception as exc:
            raise EngineError("A panorama photo is not a readable image") from exc
        max_side = 1280
        if max(image.size) > max_side:
            scale = max_side / max(image.size)
            image = image.resize((max(64, int(image.width * scale)), max(64, int(image.height * scale))), PILImage.Resampling.LANCZOS)
        arrays.append(cv2.cvtColor(np.asarray(image), cv2.COLOR_RGB2BGR))
    stitcher = cv2.Stitcher_create(cv2.Stitcher_PANORAMA if hasattr(cv2, "Stitcher_PANORAMA") else 0)
    try:
        status, panorama = stitcher.stitch(arrays)
    except Exception as exc:
        raise EngineError(f"OpenCV panorama stitching failed: {exc.__class__.__name__}") from exc
    if status != 0 or panorama is None or getattr(panorama, "size", 0) == 0:
        raise EngineError("Photos do not have enough overlap to stitch a panorama")
    height, width = panorama.shape[:2]
    if width < 512 or height < 256:
        raise EngineError("Stitched panorama is too small")
    # Center crop/pad to a 2:1 equirectangular-friendly aspect.
    if width / float(height) > 2.0:
        new_width = height * 2
        left = (width - new_width) // 2
        panorama = panorama[:, left : left + new_width]
    else:
        new_height = max(height, int(round(width / 2.0)))
        canvas = np.zeros((new_height, width, 3), dtype=np.uint8)
        top = (new_height - height) // 2
        canvas[top : top + height] = panorama
        panorama = canvas
    result = PILImage.fromarray(cv2.cvtColor(panorama, cv2.COLOR_BGR2RGB))
    buffer = io.BytesIO()
    result.save(buffer, format="PNG")
    return buffer.getvalue()
