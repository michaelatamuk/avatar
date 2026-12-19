#!/usr/bin/env python3
"""Latency and quality smoke benchmark for an Avatar deployment.

Measures speech synthesis, speech recognition and (optionally) a full lip-synced video reply,
printing p50/p95/min/mean timings and a small markdown table. Run it on the GPU host against the
loopback worker/API so network latency does not dominate the numbers:

    python scripts/benchmark.py --worker-token "$AVATAR_WORKER_TOKEN" --persona-id <id> --with-lipsync

All text is synthetic benchmark copy; nothing is stored on the server (video replies are returned
and discarded).
"""

from __future__ import annotations

import argparse
import json
import os
import statistics
import sys
import time
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

import httpx

SAMPLES: dict[str, str] = {
    "en": "Hello! This is a short latency benchmark for Avatar's speech pipeline.",
    "ru": "Привет! Это короткий тест скорости речи для голосового конвейера Avatar.",
    "zh": "你好！这是 Avatar 语音管线的一次简短延迟测试。",
}


def percentile(values: list[float], fraction: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    index = min(len(ordered) - 1, max(0, int(round(fraction * (len(ordered) - 1)))))
    return ordered[index]


def summarize(values: list[float]) -> dict[str, float]:
    return {
        "runs": len(values),
        "min_ms": round(min(values), 1),
        "p50_ms": round(percentile(values, 0.50), 1),
        "p95_ms": round(percentile(values, 0.95), 1),
        "mean_ms": round(statistics.fmean(values), 1) if values else 0.0,
        "max_ms": round(max(values), 1),
    }


def timed(call: Callable[[], Any]) -> tuple[Any, float]:
    start = time.perf_counter()
    result = call()
    return result, (time.perf_counter() - start) * 1000.0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--worker-url", default="http://127.0.0.1:8793")
    parser.add_argument("--worker-token", default=os.environ.get("AVATAR_WORKER_TOKEN", ""))
    parser.add_argument("--api-url", default="http://127.0.0.1:8787")
    parser.add_argument("--persona-id", default="")
    parser.add_argument("--username", default=os.environ.get("AVATAR_BENCH_USER", ""))
    parser.add_argument("--password", default=os.environ.get("AVATAR_BENCH_PASS", ""))
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--languages", default="en,ru,zh")
    parser.add_argument("--with-lipsync", action="store_true")
    parser.add_argument("--json-out", default="")
    parser.add_argument("--markdown-out", default="")
    args = parser.parse_args()

    headers = {"X-Avatar-Token": args.worker_token} if args.worker_token else {}
    auth = (args.username, args.password) if args.username else None
    languages = [code.strip().lower() for code in args.languages.split(",") if code.strip()]
    report: dict[str, Any] = {
        "timestamp": datetime.now(UTC).isoformat(timespec="seconds"),
        "worker_url": args.worker_url,
        "api_url": args.api_url,
        "runs": args.runs,
        "languages": languages,
        "tts": {},
        "stt": {},
    }

    with httpx.Client(timeout=300.0) as worker, httpx.Client(timeout=300.0, auth=auth) as api:
        health = worker.get(f"{args.worker_url}/health", headers=headers)
        health.raise_for_status()
        report["worker_health"] = health.json()
        voices_response = worker.get(f"{args.worker_url}/v1/voices", headers=headers)
        voices_response.raise_for_status()
        voices = voices_response.json().get("voices", [])
        voice_id = voices[0]["id"] if voices else "vivian"
        report["voice_id"] = voice_id
        print(f"worker: {report['worker_health'].get('device')} · voice: {voice_id}")

        stt_times: list[float] = []
        for language in languages:
            sample = SAMPLES.get(language, SAMPLES["en"])
            times: list[float] = []
            wav: bytes = b""
            for _ in range(max(1, args.runs)):
                response, elapsed = timed(
                    lambda: worker.post(
                        f"{args.worker_url}/v1/tts",
                        headers=headers,
                        data={"text": sample, "language": language, "voice_id": voice_id},
                    )
                )
                response.raise_for_status()
                wav = response.content
                times.append(elapsed)
            report["tts"][language] = summarize(times)
            print(f"tts {language}: p50={report['tts'][language]['p50_ms']} ms")

            stt_response, stt_elapsed = timed(
                lambda wav_bytes=wav: worker.post(
                    f"{args.worker_url}/v1/stt",
                    headers=headers,
                    files={"audio": ("bench.wav", wav_bytes, "audio/wav")},
                )
            )
            stt_response.raise_for_status()
            stt_times.append(stt_elapsed)
            report["stt"][language] = {
                "ms": round(stt_elapsed, 1),
                "text": stt_response.json().get("text", ""),
            }
            print(f"stt {language}: {stt_elapsed:.0f} ms")

        if args.with_lipsync and args.persona_id:
            video_times: list[float] = []
            video_bytes = 0
            for index in range(max(1, args.runs)):
                response, elapsed = timed(
                    lambda i=index: api.post(
                        f"{args.api_url}/api/personas/{args.persona_id}/video",
                        json={
                            "text": SAMPLES["en"] if i == 0 else "Hello again — here is a quick video reply.",
                            "language": "en",
                        },
                    )
                )
                response.raise_for_status()
                video_bytes = len(response.content)
                video_times.append(elapsed)
                print(f"video reply run {index + 1}: {elapsed:.0f} ms ({video_bytes} bytes)")
            report["video_reply"] = summarize(video_times)
            report["video_reply"]["bytes"] = video_bytes

        if args.with_lipsync and not args.persona_id:
            print("--with-lipsync skipped: pass --persona-id (a persona with a photo)")

    if args.json_out:
        with open(args.json_out, "w", encoding="utf-8") as handle:
            json.dump(report, handle, ensure_ascii=False, indent=2)

    if args.markdown_out:
        lines = [
            "| Operation | Language | Runs | p50 | p95 | min | mean |",
            "|---|---|---:|---:|---:|---:|---:|",
        ]
        for language, stats in report["tts"].items():
            lines.append(
                f"| TTS (worker) | {language} | {stats['runs']} | {stats['p50_ms']} ms | "
                f"{stats['p95_ms']} ms | {stats['min_ms']} ms | {stats['mean_ms']} ms |"
            )
        for language, stats in report["stt"].items():
            ms = stats["ms"]
            lines.append(f"| STT (worker) | {language} | 1 | {ms} ms | {ms} ms | {ms} ms | {ms} ms |")
        if "video_reply" in report:
            stats = report["video_reply"]
            lines.append(
                f"| Video reply (TTS + MuseTalk via API) | en | {stats['runs']} | "
                f"{stats['p50_ms']} ms | {stats['p95_ms']} ms | {stats['min_ms']} ms | "
                f"{stats['mean_ms']} ms |"
            )
        with open(args.markdown_out, "w", encoding="utf-8") as handle:
            handle.write("\n".join(lines) + "\n")

    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
