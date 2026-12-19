# Data and storage

All durable state belongs to one operator-controlled directory, `AVATAR_HOME` (default
`~/.avatar`). Relational state lives in SQLite; feature-owned JSON files live beside it; media,
notes, renders and audit evidence are plain files that are easy to inspect and back up.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/architecture/02-system-overview-dark.svg">
    <img alt="Step 3 system overview, local data plane: SQLite database avatar.db with 27 tables and an FTS5 index, plus files and JSON stores under ~/.avatar (AVATAR_HOME)" src="../assets/architecture/02-system-overview.svg" width="100%">
  </picture>
</p>

## SQLite core (`avatar.db`)

- Created by `avatar.db.create_db_engine`: WAL journal mode, foreign keys enabled, one session
  factory shared through `app.state.session_factory`.
- Schema comes from SQLAlchemy models in `backend/src/avatar/models.py`; additive columns added
  after release are applied through `apply_light_migrations(engine)` without destructive changes.
- 27 tables, grouped by purpose:

| Group | Tables |
| --- | --- |
| Identity & access | `User`, `UserSession`, `LocalSetting` |
| Personas, conversations & memory | `Persona`, `Conversation`, `Message`, `ConversationSummary`, `Memory`, `MemoryProvenance`, `MemoryCandidate`, `ConsentRecord`, `CoachSession` |
| Knowledge | `KnowledgeDocument`, `KnowledgeChunk` (FTS5 search, optional embedding column) |
| Presenter, media & sharing | `RenderJob`, `PresenterScript`, `WatermarkRecord`, `ShareLink` |
| Channels & embed | `Channel`, `EmbedSession`, `AnalyticsEvent` |
| MCP, approvals & delivery | `McpConnector`, `McpToolApproval`, `ApprovalRecord`, `BackgroundTask`, `WebhookEndpoint`, `WebhookDelivery` |

Key relationships: `Persona 1─* Conversation 1─* Message`; `Persona 1─* Memory 1─* MemoryProvenance`;
`Persona 1─* KnowledgeDocument 1─* KnowledgeChunk`; `ApprovalRecord` links pending tool actions to
conversations. IDs are server-generated; timestamps are UTC; JSON columns store bounded structured
data such as policy scopes and webhook events.

## File layout (`~/.avatar`)

| Path | Contents |
| --- | --- |
| `avatar.db`, `-wal`, `-shm` | SQLite database and WAL files. |
| `media/` | Uploaded persona photos and consented voice samples (`voice_meta.json` per sample). |
| `notes/` | Approved assistant notes and journal files (`note-*.md`), listed/deletable via `/api/notes`. |
| `renders/` | Presenter MP4s, thumbnails, subtitles, export pack staging. |
| `audit.jsonl` | Append-only hash-chained audit log. |
| `provenance.key` | Local signing key for provenance manifests; keep private. |
| `brand_kit.json`, `compliance.json` | Presenter brand kit and CN export profile settings. |
| `memoir/` | Memoir prompts/sessions/voice/narrations, estate settings. |
| `storybook/` | Parent voice sample, stories, narrations. |
| `reminiscence/`, `roleplay/`, `tabletop/`, `outcomes/`, `journal` | Vertical feature records (`sessions.json`, `stats.json`, `devices.json` style files). |
| `temporal_facts/`, `traces/`, `turn_taking/` | Opt-in fact timeline, turn span JSONL/stats, latency samples. |
| `devices/`, `kiosk/`, `puppet/`, `docent/`, `sandbox/`, `browser_sessions/` | Device pairings and diaries, kiosk sessions, puppet sessions, docent corpus/report, sandbox policy/approval secret, browser session profiles and screenshots. |
| `whep/`, `obs/`, `avatar_engines/`, `media_engine/` | Local relay path settings, OBS settings, avatar engine selection, media engine selection. |
| `backups/` (or chosen output) | `avatar backup` ZIP archives with manifest and checksums. |

## JSON store pattern

Feature stores use small helpers in each service:

- read returns a default when the file is missing or invalid; unknown types are ignored;
- writes go to a temporary sibling file and atomically replace the target;
- list sizes are bounded (for example the last 100-200 sessions, 200 traces, 1000 latency samples);
- secrets are stored only as hashes or server-side settings (device tokens, WHEP viewer tokens,
  browser live-view tokens), never in list responses;
- every store validates text lengths, ranges and allowed kinds before writing.

## Backup and restore

`services/backup.py` backs up a live instance consistently:

1. Snapshot SQLite with the SQLite backup API into a temporary file while the instance runs.
2. Collect the audit log, notes, media, database, settings and other home files into `backup.zip`
   with `manifest.json` (`avatar-backup-v1`) and SHA-256 checksums per member.
3. `avatar restore --from backup.zip` validates the manifest, rejects path traversal and checksum
   mismatches, and restores atomically. An existing non-empty home is moved aside to
   `<home>.pre-restore-<time>` when `--force` is given instead of being overwritten.

## Privacy, archive and receipts

- **Forget by scope** (`POST /api/data/forget`) deletes the selected scope (conversation/messages,
  memories, voice sample and consent, renders, shares, knowledge documents) and returns a
  timestamped receipt; the deletion is also an audit event. Revoking a voice clone removes clips
  rendered with it.
- **Data archive** (`services/data_archive.py`) creates a one-click ZIP of local data — personas,
  chats, memories and provenance, notes, tasks, knowledge documents, consents, channel/share
  metadata, settings, audit log and media — excluding API keys, tokens, password hashes and
  signing keys. A deletion report verifies the audit hash chain.
- **Deleting a persona** removes its database rows, photo, voice sample and renders.
- **Retention** — feature stores keep bounded history, journal files are markdown notes, estate
  settings support multi-decade retention years, and the optional `traces/` store is opt-in and
  capped at 200 turns.

## Data archive, backup download and restore (December 2026)

- `GET /api/data/export` returns the ZIP data archive; `GET /api/data/deletion-report` returns the
  audit-verified deletion report.
- `GET /api/data/backup` streams a checksummed full-home backup ZIP (SQLite snapshot, media,
  notes, renders) and `POST /api/data/restore` restores an uploaded backup ZIP, keeping an
  existing studio folder aside as a pre-restore copy and recording the restore in the audit log.
- Settings -> Data & privacy exposes both actions with a two-step restore confirmation and keeps
  deletion receipts downloadable as JSON.
