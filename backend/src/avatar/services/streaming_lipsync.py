"""Streaming lip-sync contract, worker pool and idle-loop helpers (A4)."""

from __future__ import annotations

import random
import struct
from typing import Any

TARGET_FPS = 25.0
MIN_PARTIAL_FPS_RATIO = 1.15
SHAPED_NOISE_AMPLITUDE = 24
SHAPED_NOISE_RATE = 16000
SHAPED_NOISE_FRAME_MS = 20


class StreamingLipSyncConfig:
    """Constants shared by the streaming contract endpoints and tests."""

    target_fps = TARGET_FPS
    min_partial_ratio = MIN_PARTIAL_FPS_RATIO
    shaped_noise_amplitude = SHAPED_NOISE_AMPLITUDE
    shaped_noise_rate = SHAPED_NOISE_RATE
    shaped_noise_frame_ms = SHAPED_NOISE_FRAME_MS


def should_emit_partial(measured_fps: float, target_fps: float = TARGET_FPS) -> bool:
    """Emit partial frames only when measured FPS is at least 1.15x the target."""
    if target_fps <= 0:
        raise ValueError("target_fps must be positive")
    if measured_fps < 0:
        raise ValueError("measured_fps cannot be negative")
    return measured_fps >= target_fps * MIN_PARTIAL_FPS_RATIO


def stream_plan(
    total_frames: int,
    measured_fps: float,
    *,
    target_fps: float = TARGET_FPS,
    partial_batch_frames: int = 4,
) -> dict[str, Any]:
    """Decide partial frame batches vs waiting for a clause boundary."""
    if total_frames < 0 or total_frames > 100000:
        raise ValueError("total_frames must be between 0 and 100000")
    if partial_batch_frames < 1 or partial_batch_frames > 100:
        raise ValueError("partial_batch_frames must be between 1 and 100")
    gate = should_emit_partial(measured_fps, target_fps)
    if gate:
        batches = [
            {
                "start_frame": start,
                "count": min(partial_batch_frames, total_frames - start),
                "kind": "partial",
            }
            for start in range(0, total_frames, partial_batch_frames)
        ]
    else:
        batches = (
            [{"start_frame": 0, "count": total_frames, "kind": "clause_wait"}]
            if total_frames
            else []
        )
    return {
        "emit_partial": gate,
        "measured_fps": round(measured_fps, 2),
        "target_fps": target_fps,
        "required_fps": round(target_fps * MIN_PARTIAL_FPS_RATIO, 2),
        "batches": batches,
    }


class WorkerPool:
    """One worker = one live session; returns explicit busy/queued state, never oversubscribes."""

    def __init__(self, size: int = 1) -> None:
        if size < 1 or size > 32:
            raise ValueError("Worker pool size must be between 1 and 32")
        self.size = size
        self.workers: list[str | None] = [None] * size

    def acquire(self, session_id: str) -> dict[str, Any]:
        clean = " ".join(str(session_id).split())[:100]
        if not clean:
            raise ValueError("session_id is required")
        for index, active in enumerate(self.workers):
            if active == clean:
                return {"status": "active", "session_id": clean, "worker": index, "queued": False}
        for index, active in enumerate(self.workers):
            if active is None:
                self.workers[index] = clean
                return {"status": "active", "session_id": clean, "worker": index, "queued": False}
        return {
            "status": "busy",
            "session_id": clean,
            "worker": None,
            "queued": True,
            "retry_after_ms": 500,
            "reason": "All media workers are busy; do not oversubscribe GPU/VRAM",
        }

    def release(self, session_id: str) -> bool:
        for index, active in enumerate(self.workers):
            if active == session_id:
                self.workers[index] = None
                return True
        return False

    def status(self) -> dict[str, Any]:
        active = [worker for worker in self.workers if worker is not None]
        return {
            "size": self.size,
            "active": len(active),
            "available": self.size - len(active),
            "sessions": active,
        }


def shaped_noise_pcm(
    *,
    frames: int = 320,
    sample_rate: int = SHAPED_NOISE_RATE,
    amplitude: int = SHAPED_NOISE_AMPLITUDE,
    seed: int = 7,
) -> bytes:
    """Low-level shaped noise PCM16 for live silence (never all-zero frames)."""
    if sample_rate < 8000 or sample_rate > 48000:
        raise ValueError("sample_rate must be between 8000 and 48000")
    if frames < 1 or frames > sample_rate * 2:
        raise ValueError("frames must be between 1 and two seconds")
    if amplitude < 1 or amplitude > 256:
        raise ValueError("amplitude must be between 1 and 256")
    rng = random.Random(seed)
    samples = []
    previous = 0.0
    for _ in range(frames):
        # First-order low-pass shaping with slight dither; never produce a zero block.
        target = rng.uniform(-float(amplitude), float(amplitude))
        value = previous * 0.65 + target * 0.35
        previous = value
        samples.append(int(max(-amplitude, min(amplitude, round(value)))))
    if not any(samples):
        samples[0] = 1
    return struct.pack(f"<{frames}h", *samples)


def idle_loop_spec(
    *,
    canvas_width: int,
    canvas_height: int,
    face_bbox: list[int] | tuple[int, int, int, int],
    sample_rate: int = SHAPED_NOISE_RATE,
    noise_amplitude: int = SHAPED_NOISE_AMPLITUDE,
) -> dict[str, Any]:
    """Bake an idle loop on the same canvas/bbox used by speaking frames."""
    if canvas_width < 64 or canvas_width > 8192 or canvas_height < 64 or canvas_height > 8192:
        raise ValueError("canvas dimensions must be between 64 and 8192")
    if len(face_bbox) != 4:
        raise ValueError("face_bbox must be [x1, y1, x2, y2]")
    x1, y1, x2, y2 = [int(value) for value in face_bbox]
    if not (0 <= x1 < x2 <= canvas_width and 0 <= y1 < y2 <= canvas_height):
        raise ValueError("face_bbox must lie inside the canvas")
    if sample_rate < 8000 or sample_rate > 48000:
        raise ValueError("sample_rate must be between 8000 and 48000")
    if noise_amplitude < 1 or noise_amplitude > 256:
        raise ValueError("noise_amplitude must be between 1 and 256")
    return {
        "canvas": {"width": canvas_width, "height": canvas_height},
        "bbox": [x1, y1, x2, y2],
        "same_canvas_as_speaking": True,
        "baked": True,
        "zero_gpu_cost": True,
        "silence_audio": {
            "kind": "shaped_noise",
            "sample_rate": sample_rate,
            "amplitude": noise_amplitude,
            "frame_ms": SHAPED_NOISE_FRAME_MS,
            "reason": "zeros are out-of-distribution and can cause phantom mouthing",
        },
    }


def streaming_config() -> dict[str, Any]:
    return {
        "target_fps": TARGET_FPS,
        "min_partial_fps_ratio": MIN_PARTIAL_FPS_RATIO,
        "required_partial_fps": round(TARGET_FPS * MIN_PARTIAL_FPS_RATIO, 2),
        "pcm_chunk_ms": SHAPED_NOISE_FRAME_MS,
        "idle": {
            "baked_loop": True,
            "same_canvas_and_bbox": True,
            "shaped_noise_amplitude": SHAPED_NOISE_AMPLITUDE,
            "shaped_noise_sample_rate": SHAPED_NOISE_RATE,
        },
        "worker_policy": "one worker = one live session; pooled workers return explicit busy",
        "worker_extension_bundled": False,
        "note": (
            "Backend contract and helpers; the persistent MuseTalk server still needs its "
            "streaming endpoint enabled on the worker host."
        ),
    }
