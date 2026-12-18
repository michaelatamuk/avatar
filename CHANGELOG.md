# Changelog

All notable changes to Avatar are documented here. The format follows Keep a Changelog and the
project uses Semantic Versioning.

## [0.1.0-dev] — 2026-12-19

### Added

- Foundation milestone for the new Avatar product: private, self-hosted embodied AI agents.
- FastAPI backend with SQLite storage, settings via `AVATAR_*`, and `avatar serve` CLI.
- Persona library with four built-in modes (companion, coach, assistant, presenter), custom
  personas, memory notes, conversations, messages, and safe custom photo uploads.
- Provider layer: deterministic offline `mock`, OpenAI-compatible endpoints, and Ollama.
- Responsive React studio with a new night-studio visual identity, persona switcher, chat,
  persona creation modal, and mobile layout.
- Apache-2.0 license, architecture/roadmap/security docs, foundation ADR, tests and CI.

### Not yet implemented

- Voice input/output, voice cloning, GPU lip-sync worker and WebRTC live calls (M1).
- Automatic memory extraction, coach scenarios and presenter export (M2).
- openJiuwen agent adapter and JiuwenSwarm bridge (M3).
- Public deployment and packaging (M4).
