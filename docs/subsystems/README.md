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

The architecture deck has 11 numbered steps. Every step exists in a light and a dark variant under
`docs/assets/architecture/`; each SVG carries its own title, flow summary and legend. Steps 1–2 are
user-facing; steps 3–11 are the technical architecture walkthrough in
[docs/architecture.md](../architecture.md).

| Step | Diagram (light) | Dark | Used by |
| --- | --- | --- | --- |
| 1 | [00-what-avatar-does.svg](../assets/architecture/00-what-avatar-does.svg) | `00-what-avatar-does-dark.svg` | [Architecture, Step 1](../architecture.md#step-1--avatar-at-a-glance) |
| 2 | [01-user-journeys.svg](../assets/architecture/01-user-journeys.svg) | `01-user-journeys-dark.svg` | [Architecture, Step 2](../architecture.md#step-2--user-journeys) |
| 3 | [02-system-overview.svg](../assets/architecture/02-system-overview.svg) | `02-system-overview-dark.svg` | [Data and storage](data-and-storage.md), [Architecture, Step 3](../architecture.md#step-3--system-overview) |
| 4 | [03-local-turn.svg](../assets/architecture/03-local-turn.svg) | `03-local-turn-dark.svg` | [Conversation engine](conversation-engine.md), [Architecture, Step 4](../architecture.md#step-4--local-only-request-path-offline-demo-provider) |
| 5 | [04-model-path.svg](../assets/architecture/04-model-path.svg) | `04-model-path-dark.svg` | [Architecture, Step 5](../architecture.md#step-5--model-request-path-cloud-or-local-endpoint) |
| 6 | [05-agent-tools.svg](../assets/architecture/05-agent-tools.svg) | `05-agent-tools-dark.svg` | [Architecture, Step 6](../architecture.md#step-6--agent-path-openjiuwen-reactagent-tools-and-approvals) |
| 7 | [06-voice-live.svg](../assets/architecture/06-voice-live.svg) | `06-voice-live-dark.svg` | [Voice and media](voice-and-media.md), [Architecture, Step 7](../architecture.md#step-7--voice-speech-video-replies-and-live-calls) |
| 8 | [07-present-render.svg](../assets/architecture/07-present-render.svg) | `07-present-render-dark.svg` | [Architecture, Step 8](../architecture.md#step-8--present-render-export-and-verify) |
| 9 | [08-knowledge.svg](../assets/architecture/08-knowledge.svg) | `08-knowledge-dark.svg` | [Architecture, Step 9](../architecture.md#step-9--knowledge-citations-and-embeddings) |
| 10 | [09-trust-egress.svg](../assets/architecture/09-trust-egress.svg) | `09-trust-egress-dark.svg` | [Trust and safety](trust-and-safety.md), [Architecture, Step 10](../architecture.md#step-10--trust-boundary-egress-audit-and-public-surfaces) |
| 11 | [10-deployment.svg](../assets/architecture/10-deployment.svg) | `10-deployment-dark.svg` | [Deployment and operations](deployment-and-operations.md), [Architecture, Step 11](../architecture.md#step-11--deployment-topology-processes-and-ports) |
| Alias | [architecture-overview.svg](../assets/architecture/architecture-overview.svg) | `architecture-overview-dark.svg` | Copy of Step 3 (`02-system-overview`) for README and [ARCHITECTURE.md](../../ARCHITECTURE.md) |

Use the `-dark.svg` file next to each name for dark backgrounds.
