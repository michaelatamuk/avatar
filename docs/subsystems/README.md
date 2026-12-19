# Subsystem guides

[ARCHITECTURE.md](../../ARCHITECTURE.md) is the one-page map. Each guide below goes one level
deeper: where the code lives, how data moves, which invariants hold and how failures behave.

| Guide | Read it for |
| --- | --- |
| [Web Studio](web-studio.md) | The React PWA, screens, modals, voice UX, mobile layout, accessibility and build. |
| [API server](api-server.md) | FastAPI app factory, middleware, route domains, schemas, SSE/WebSocket and static hosting. |
| [Conversation engine](conversation-engine.md) | Personas and modes, context assembly, providers, memory, knowledge, coach and approvals. |
| [Voice and media](voice-and-media.md) | The worker boundary, STT/TTS/lip-sync, streaming, live calls, barge-in and additive media contracts. |
| [Presenter and provenance](presenter-and-provenance.md) | Presenter renders, exports, labels, watermarks, AIGC metadata, manifests and `/verify`. |
| [Trust and safety](trust-and-safety.md) | Moderation, wellness policy, approvals, consent, wellbeing, privacy, audit and egress. |
| [Data and storage](data-and-storage.md) | SQLite schema groups, `~/.avatar` layout, JSON stores, backup/restore and receipts. |
| [Integrations and packs](integrations-and-packs.md) | Channels, shares, webhooks, MCP, AG-UI, devices, kiosk, OBS/WHEP and vertical packs. |
| [Deployment and operations](deployment-and-operations.md) | Topologies, ports, environment groups, reverse proxy, shells, diagnostics and benchmarks. |

## Architecture diagrams

Every diagram exists in a light and a dark variant under `docs/assets/architecture/`:

| Diagram | Used by |
| --- | --- |
| [architecture-overview.svg](../assets/architecture/architecture-overview.svg) | README, [ARCHITECTURE.md](../../ARCHITECTURE.md) |
| [request-lifecycle.svg](../assets/architecture/request-lifecycle.svg) | [Conversation engine](conversation-engine.md) |
| [media-pipeline.svg](../assets/architecture/media-pipeline.svg) | [Voice and media](voice-and-media.md) |
| [live-call-sequence.svg](../assets/architecture/live-call-sequence.svg) | [Voice and media](voice-and-media.md) |
| [trust-boundaries.svg](../assets/architecture/trust-boundaries.svg) | [Trust and safety](trust-and-safety.md) |
| [data-model.svg](../assets/architecture/data-model.svg) | [Data and storage](data-and-storage.md) |
| [deployment-topology.svg](../assets/architecture/deployment-topology.svg) | [Deployment and operations](deployment-and-operations.md) |

Use the `-dark.svg` file next to each name for dark backgrounds.
