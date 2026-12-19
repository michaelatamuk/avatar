# Third-party notices and licenses

Avatar's own source code, documentation, copywriting, interface design, icons and generated
artwork are original work by the Avatar contributors and are licensed under the **Apache License
2.0** (see [`LICENSE`](LICENSE)). Third-party software, model weights and assets remain under
their own licenses; they are **not** relicensed by Avatar.

This file is a good-faith inventory as of **2026-12-19 (v0.1.0)**. Before redistributing a
commercial build, verify the current license text of every dependency and model/weight you ship.
A machine-readable CycloneDX SBOM can be generated with `python scripts/generate_sbom.py` (CI
uploads it as the `avatar-sbom` artifact, and the v0.1.0 SBOM is attached to the GitHub release).

## 1. Shipped runtime dependencies (installed via package managers)

### Backend (`avatar-runtime`)

| Component | License | Use |
|---|---|---|
| FastAPI | MIT | API framework |
| Starlette | BSD-3-Clause | ASGI toolkit (via FastAPI) |
| Uvicorn | BSD-3-Clause | ASGI server |
| SQLAlchemy | MIT | ORM / SQLite access |
| Pydantic | MIT | Schemas and settings |
| pydantic-settings | MIT | Environment configuration |
| httpx | BSD-3-Clause | Worker / JiuwenSwarm / LLM HTTP client |
| python-multipart | Apache-2.0 | Multipart form uploads |

### Web studio (`web/`)

| Component | License | Use |
|---|---|---|
| React / React DOM | MIT | UI framework |
| Vite | MIT | Build tooling |
| TypeScript | Apache-2.0 | Type checking (dev) |
| Vitest | MIT | Unit tests (dev) |

### Optional agent extra (`backend[agent]`)

| Component | License | Use |
|---|---|---|
| openJiuwen (`openjiuwen` agent-core / harness) | Apache-2.0 | ReActAgent runtime, interrupt/confirm rails, tools |
| opentelemetry-exporter-otlp-proto-common | Apache-2.0 | Telemetry export support required by openJiuwen extras |

## 2. Optional engines and model weights (downloaded separately, not in this repository)

These are installed by the operator through setup scripts or configuration. **Code licenses and
model-weight licenses are separate**; review both for your jurisdiction and use case.

| Component | Code license | Weights / assets note |
|---|---|---|
| Qwen3-TTS (`Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice`, `-Base`) | Apache-2.0 (`qwen-tts` package and Qwen3-TTS repository) | Published by Qwen/Alibaba under Apache-2.0 per model cards; verify the model card at download time |
| faster-whisper | MIT | — |
| CTranslate2 | MIT | — |
| Whisper `large-v3` weights | MIT (OpenAI Whisper) | Converted weights fetched by faster-whisper; MIT per upstream |
| MuseTalk 1.5 | MIT | Code is MIT. The setup script also downloads third-party checkpoints and models (e.g. `sd-vae-ft-mse`, face-parsing/landmark/whisper components) whose own licenses and terms apply; check them before commercial redistribution |
| FFmpeg (static build under `third_party/MuseTalk/ffmpeg-static`) | LGPL/GPL depending on build configuration | Installed separately by `deploy/setup-musetalk.sh`; not committed to this repository. Review the build's `--enable-gpl`/`--enable-version3` flags if you redistribute it |
| openJiuwen agent-memory / retrieval extras (optional, future) | Apache-2.0 | Not bundled or required by v0.1.0 |

## 3. External services (optional, operator-configured)

- **LLM APIs** (for example DeepSeek, OpenAI-compatible, Ollama): the public demo points at a
  DeepSeek OpenAI-compatible endpoint for text replies. No provider code is bundled; usage is
  governed by the provider's terms and the operator's own API key.
- **Cloudflare quick tunnel / Caddy**: the demo uses a Caddy reverse proxy (Apache-2.0) and an
  operator-run Cloudflare tunnel. Neither is bundled in this repository.

## 4. Research reviewed — no code or assets copied

The following projects and products were studied as **public research and inspiration for
requirements only**: honwee/mynah, Lynpoint/CyberVerse, PunithVT/ai-avatar-system,
datascale-ai/opentalking, HumanAIGC-Engineering/OpenAvatarChat, lipku/LiveTalking,
Enntity/sparklive, openspline/openspline, Soul-AILab/SoulX-FlashHead, Alibaba-Quark/LiveAvatar,
Open-LLM-VTuber, moeru-ai/airi, semperai/amica, Meta's EchoMimicV3/Ditto, OmniAvatar,
FantasyTalking, Linly-Talker, Duix/HeyGem, and commercial/Chinese digital-human and companion
products (HeyGen, Synthesia, D-ID, Tavus, Runway, Hedra, Akool, Colossyan, Elai, Captions,
Anam, Simli, LemonSlice, and Chinese platforms covered in `docs/plan.md`).

**No source code, UI, icons, screenshots, prompts, text, datasets, weights or other assets from
those projects or products were copied into Avatar.** References to them live only in research
and planning documents (`docs/plan.md`, `docs/positioning.md`, decision `0002`) where sources are
cited transparently. See
[`docs/decisions/0002-clean-room-and-licensing.md`](docs/decisions/0002-clean-room-and-licensing.md).

All product names, logos and trademarks mentioned in documentation belong to their respective
owners and are used for identification only. Avatar is not affiliated with or endorsed by any of
them.

## 5. Original Avatar assets

- `docs/assets/banner-hero-v2*.jpg`, `docs/assets/hero-concepts/*`, `docs/assets/banner.svg`,
  `docs/assets/reply-pipeline.svg`, `web/public/favicon.svg`, `web/public/icon-*.png`,
  `web/public/apple-touch-icon.png`, and studio screenshots (`docs/assets/studio-demo.jpg`,
  `docs/assets/persona-studio.jpg`) were created for Avatar. The host portrait / lip-synced demo
  clips use a photo supplied by the project owner for Avatar's README and demo, with permission.
- The built-in persona prompts and coach scenarios are original text written for Avatar.
- System fonts are used at runtime; no font files are bundled.
