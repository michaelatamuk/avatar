# Streaming lip-sync contract and idle loops

Backend contract and helpers for streaming lip-sync; the persistent MuseTalk
worker still needs its PCM-chunk streaming endpoint enabled on the worker host.

## Rules

- Partial frame batches are emitted only when measured FPS is at least
  `1.15 x target_fps` (`25 -> 28.75` fps); otherwise wait for a clause boundary.
- `WorkerPool` maps one worker to one live session and returns explicit
  `active` or `busy` (`queued: true`, `retry_after_ms: 500`) instead of
  oversubscribing GPU/VRAM.
- Idle loops use the same canvas and face bbox as speaking frames
  (`IdleLoopSpec`, `zero_gpu_cost: true`, `baked: true`).
- Live silence uses low-level shaped noise PCM16 (`amplitude` 1-256, default 24,
  16 kHz, 20 ms frames) instead of all-zero frames, which are out-of-distribution
  for lip-sync models and can cause phantom mouthing.

## Endpoints

- `GET /api/live/lipsync/config` - thresholds, idle settings, worker policy.
- `GET /api/live/lipsync/capacity` - pool status.
- `POST /api/live/lipsync/sessions/{id}/acquire` / `release` - session slots.
- `POST /api/live/lipsync/idle-spec` - validated idle canvas/bbox/noise spec.
- `POST /api/live/lipsync/plan` - partial-vs-clause plan for frame counts.
