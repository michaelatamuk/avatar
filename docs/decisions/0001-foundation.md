# 0001 — Avatar foundation decisions

> Date: 2026-12-19 · Status: accepted
> Context: the user asked for one Avatar product that can cover all modes and audiences, desktop
> and mobile, public open source, custom photo/voice and openJiuwen integration. The user delegated
> the remaining technical choices.

## Decisions

1. **Name and scope** — the new product is called **Avatar**. The earlier presence-widget project
   was renamed to `avatar-presence-archive`, archived on GitHub and its server/tunnel stopped.
2. **Product shape** — one core engine with four modes: companion, coach, assistant, presenter.
   Personas are templates over the same conversation engine; modes differ by prompt addendum,
   suggested UX and planned tool policies.
3. **Client** — responsive web/PWA first (React + Vite + TypeScript), covering desktop and mobile
   browsers. Installable shells (Tauri/Capacitor) come after the PWA is solid.
4. **Backend** — Python 3.11+, FastAPI, SQLAlchemy 2, SQLite by default with WAL; local media under
   `~/.avatar`. Chosen for fast iteration, easy self-hosting and straightforward openJiuwen
   integration (openJiuwen is Python).
5. **LLM providers** — provider interface with `mock` (offline, deterministic, default for tests),
   OpenAI-compatible HTTP (OpenAI, DeepSeek, Qwen, OpenRouter, vLLM, etc.) and Ollama. Keys only
   from environment variables; never stored in the repo or database.
6. **Languages** — model and API are language-agnostic; personas default to `auto` and mirror the
   user's language. First-class target languages for speech milestones: English, Russian, Chinese.
7. **Compute** — hybrid. API can run on a laptop without a GPU; real-time lip-sync/voice rendering
   runs on a separate GPU worker. Development target is the available server with an NVIDIA H100
   NVL (96 GB VRAM), kept private and isolated from the other hosted projects.
8. **Interaction** — one studio covering live voice+video call, text chat with spoken replies, and
   async presenter video export. The foundation milestone ships text chat; M1 adds voice/video.
9. **Avatars** — built-in personas plus user-created personas; custom photo upload is implemented
   in M0; voice presets and consented zero-shot voice cloning arrive in M1.
10. **openJiuwen** — dedicated adapter milestone (M3): `ReActAgent` + rails/interrupts mapped to
    approval cards, plus a JiuwenSwarm bridge. No auto-approval; decisions stay with the user.
11. **Open source** — public GitHub repository `michaelatamuk/avatar`, Apache-2.0 license, docs,
    tests and CI from the start. Public demo only behind HTTPS/auth with explicit AI labeling.
12. **Privacy guardrails** — local-first storage, no telemetry, no external assets, explicit
    consent for voice/photo, deletion controls, bounds on uploads and messages.

## Consequences

- The first usable demo works without a GPU and without an API key (`mock` provider).
- Real-time video requires the GPU worker; the UI must clearly show capability status instead of
  faking progress.
- Model weights and their licenses must be verified before bundling or commercial hosting.
- M1/M2 scope is large; milestones are ordered so each produces a usable slice for one user at a
  time, then opens to public deployment.
