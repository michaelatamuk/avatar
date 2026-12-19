# Trust and safety

Avatar works with faces, voices, memories and tools, so consent, approval, labelling and evidence
are product features, not afterthoughts. The rule is simple: **the local owner stays in control,
and any output that could be mistaken for a real person or real advice is labelled and checked.**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/architecture/09-trust-egress-dark.svg">
    <img alt="Step 10 trust boundary and egress: local components on this machine, external services only when configured, the gate and audit receipt for each component, and two documented gaps in code" src="../assets/architecture/09-trust-egress.svg" width="100%">
  </picture>
</p>

## Input and context guards

- **Upload validation** - photos must be JPEG/PNG/WebP under 8 MiB; audio under 25 MiB and an
  allowed audio type; generated safe file names outside the web root.
- **Prompt-injection screening** - `services/injection_guard.py` scans retrieved knowledge chunks
  and vision descriptions before they can enter a model prompt; suspicious text is treated as
  data, never instructions.
- **Vision one-shot** - **Look** and `POST /api/coach/visual-assist` require explicit consent, send
  the image once, store nothing, and pass the description through injection screening.
- **Egress allowlist** - `AVATAR_EGRESS_ALLOWLIST` restricts cloud LLM, vision and JiuwenSwarm
  destinations by host or wildcard; blocked attempts are audited as metadata only.
- **Cloud redaction** - `AVATAR_REDACT_CLOUD=true` strips API keys/tokens and payment-card numbers
  from the copy sent to an external provider; the local transcript is unchanged.

## Output and speech policy

- **Moderation gate** - `services/moderation.py` blocks configured phrases and severe categories
  before TTS, embed speech, Presenter renders and live-call audio. Audit events store category,
  length and SHA-256 only.
- **Wellness claim policy** - `services/wellness_policy.py` enforces a "wellness support, not
  therapy" scope. It blocks diagnosis, medication/dosage/prescribe, cure/therapy claims and
  OTP/password/code requests, returns crisis resources and human escalation on self-harm cues, and
  supports state-law gating via `AVATAR_WELLNESS_ALLOWED_STATES`. It is wired into chat replies
  (blocked claims are replaced with a safe refusal and audited) and output moderation before
  speech. `GET /api/wellness/policy` and `POST /api/wellness/claim-check` expose the policy.
- **Crisis support** - `guardrails.detect_crisis()` surfaces a localized support card (988,
  Samaritans, 12356, 112, local emergency) and skips tools and auto-memory for that turn.
- **Child safety** - `/api/child-safety/*` exposes the child-education policy, a guardian
  dashboard (minor mode, limits, guardian/emergency contacts, today's usage, alerts) and a clone
  guard that prohibits child face/voice cloning and requires stored guardian consent under 14.

## Approvals and action safety

Consequential actions never run silently or from voice approval:

- **Assistant tools** - openJiuwen `ConfirmInterruptRail` pauses on writes/deletes/reminders;
  `ApprovalRecord` persists the pending action with summary, risk, arguments and expiry; the
  Studio shows Approve / Decline and optionally lets the user edit note text. Approvals survive
  restarts and every decision is audited.
- **MCP connectors** - connectors start disabled and untrusted; the operator allowlists tools and
  sets per-tool approval/scopes. Approval-flagged calls wait for an on-screen card. Audit stores
  argument hashes, not raw secrets.
- **MCP sandbox policy** - `services/sandbox.py` selects a container-gateway, microVM or plain
  Windows stdio allowlist backend, enforces per-session limits (requests, output, wall time,
  memory, CPU), rejects shell metacharacters and issues five-minute HMAC approval tokens bound to
  server + executable.
- **Browser automation policy** - `services/browser_automation.py` uses per-session isolated
  profiles, domain allowlists, private-network/credential URL checks, one-time live-view tokens,
  pause/human takeover, commitment approvals and screenshot evidence with SHA-256.
- **Device bridge guardian limits** - paired devices enforce daily message caps, quiet hours,
  blocked words, token hashing and immediate revocation.

## Consent, wellbeing and legacy controls

- **Voice consent** - custom voice upload requires a bilingual consent statement; consent records
  store subject, scope, timestamp and evidence hash. Samples can be replaced or deleted; deletion
  removes consent metadata. Uploading a portrait close to another persona's photo shows a
  likeness-permission warning.
- **Wellbeing** - minor mode, daily minutes, quiet hours, break reminders, Real talk switch, clear
  speech mode, guardian/emergency contacts, under-14 guardian-consent note and a calming Calm mode.
- **Estate lifecycle** - `/api/memoir/estate` records documented/executor/incapacity triggers,
  posthumous playback opt-in requiring verified executor/next-of-kin contacts and a written
  instruction, retention years, and access evaluation that keeps real recordings as the family
  default and always labels generated-in-style playback as synthetic.

## Audit, privacy and evidence

- **Hash-chained audit log** - `~/.avatar/audit.jsonl` records approvals, tool calls, consent,
  exports, deletions and safety events; `GET /api/audit/verify` checks the chain, `/api/audit/export`
  downloads JSONL, `/api/audit/events` returns per-event counts, and the Studio Audit panel filters
  by event.
- **Forget by scope** - the Privacy panel lists conversations/messages, memories, voice sample and
  consent, renders, shares and knowledge documents; each scope can be forgotten separately with
  two-step confirmation, a downloadable receipt and an audit event. Deleting a persona removes
  everything including its photo.
- **Archive and deletion report** - a one-click ZIP of local data excluding API keys, tokens,
  password hashes and signing keys, plus a JSON report of deletion events and audit-chain status.
- **Backup and restore** - `avatar backup` snapshots database, audit, notes, media and settings
  with a manifest and checksums; `avatar restore` validates every checksum and keeps an existing
  home aside unless forced.
- **Labels, provenance and transparency** - see
  [presenter-and-provenance.md](presenter-and-provenance.md); every generated output carries a
  visible label, watermark, AIGC metadata and signed manifest; the docent pack exports an
  ATRS-style transparency record; `/accessibility` publishes a WCAG 2.2 AA / EN 301 549
  partial-conformance statement.
- **Local only** - all trust/safety services operate on local files; no policy text or chat content
  is sent anywhere by these modules.

## Egress summary, provenance chips and approvals (December 2026)

- `GET /api/egress/summary` lists configured destinations (LLM, voice worker, JiuwenSwarm bridge,
  one-shot vision, embeddings), local-only status and egress receipt count; the Truth pill opens
  this sheet and labels local, cloud-model and private-server contexts.
- `GET /api/meta` includes capability `reasons` (voice worker, renderer, agent extra, vision model)
  and `GET /api/system/availability` returns the Labs availability manifest (Available, Needs
  setup, Contract only).
- Approval cards are shared across the legacy room, Practice and Talk & Play: plain-intent title,
  summary first, editable supported arguments, **Approve once** / **Decline**, a note that
  approvals happen on this screen only, and a Details disclosure (tool, risk, expiry, arguments).
- Assistant messages, clip results, share pages and embed footers show an "AI-generated · How this
  was made" provenance chip that opens the provenance sheet or links to `/verify`.
