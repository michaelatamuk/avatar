# Avatar latency benchmarks

Measured on the project's GPU server on **2026-12-19** using
[`scripts/benchmark.py`](../scripts/benchmark.py) against the loopback worker (`127.0.0.1:8793`)
and API (`127.0.0.1:8787`), so public-tunnel and internet latency are **not** included.

## Environment

| Item | Value |
|---|---|
| GPU | NVIDIA H100 NVL, 95,830 MiB VRAM, driver 595.112.07 |
| API / backend | Python 3.12.13, FastAPI, local SQLite |
| STT model | faster-whisper `large-v3` (CUDA) |
| TTS model | Qwen3-TTS `Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice`, preset voice `vivian` |
| Lipsync | Persistent MuseTalk 1.5 renderer (`deploy/musetalk_server.py`), prepared-face cache warm |
| Runs | 5 per TTS language and video reply; 1 STT run per language (on the synthesized WAV) |

## Results

| Operation | Language | Runs | p50 | p95 | min | mean |
|---|---|---:|---:|---:|---:|---:|
| TTS (worker, whole sample sentence) | en | 5 | 5712 ms | 7162 ms | 5674 ms | 6031 ms |
| TTS (worker, whole sample sentence) | ru | 5 | 5825 ms | 6077 ms | 4830 ms | 5660 ms |
| TTS (worker, whole sample sentence) | zh | 5 | 4504 ms | 5577 ms | 4317 ms | 4677 ms |
| STT (worker) | en | 1 | 659 ms | 659 ms | 659 ms | 659 ms |
| STT (worker) | ru | 1 | 272 ms | 272 ms | 272 ms | 272 ms |
| STT (worker) | zh | 1 | 306 ms | 306 ms | 306 ms | 306 ms |
| Video reply (TTS + MuseTalk via API, short reply) | en | 5 | 6910 ms | 10451 ms | 6672 ms | 7937 ms |

Raw markdown from the run is reproduced in [`docs/benchmarks-latest.md`](benchmarks-latest.md).

## How to read this

- **TTS dominates reply latency.** The benchmark synthesizes the whole sample sentence in one
  call (5–6 s p50 for English/Russian, ~4.5 s for Chinese). The browser avoids waiting for a
  whole long answer by splitting replies into short sentence chunks and prefetching the next
  chunk, so time-to-first-audio is much lower than whole-reply TTS. The live-call endpoint
  synthesizes the reply as one clip.
- **STT is fast** (0.27–0.66 s for the short synthesized sentences), so speech recognition adds
  little to a live turn.
- **Lip-synced video replies** are ~6.9 s p50 / ~10.5 s p95 for a short sentence with the
  persistent MuseTalk server and a warm prepared-face cache. A first render for a brand-new face
  is slower (face detection + caching, historically ~50 s on the first clone/lipsync run); the
  earlier subprocess fallback took ~20–30 s per clip vs ~13 s after the persistent renderer and
  now ~7 s in this short-reply run.
- **Not measured here:** browser playback, end-to-end live-call time-to-first-audio,
  stop-to-silence/barge-in latency, and public-internet RTT through the demo tunnel. Those belong
  to the next benchmark iteration tracked in `docs/plan.md` (A2, G4, G9).

## Reproduce

On the GPU host, from the repository checkout:

```bash
set -a; . backend/.env; set +a
export PYTHONPATH=""
backend/.venv/bin/python scripts/benchmark.py \
  --worker-url http://127.0.0.1:8793 \
  --api-url http://127.0.0.1:8787 \
  --worker-token "$AVATAR_WORKER_TOKEN" \
  --persona-id <persona-id-with-photo> \
  --runs 5 --with-lipsync \
  --markdown-out /tmp/avatar-bench.md
```

The script only measures synthetic benchmark text and discards returned video clips.
