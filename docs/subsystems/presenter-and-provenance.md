# Presenter and provenance

Presenter studio turns a prompt or script into a labelled, verifiable talking-head video. Every
generated file is traceable back to its inputs through layered labels, an inaudible watermark,
embedded metadata and a signed manifest.

## Where it lives

| Module | Responsibility |
| --- | --- |
| `services/presenter.py` | Styles, script drafting, translation, segments, preview planning, render jobs and the sequential `RenderQueue`. |
| `services/voice.py` | Calls the worker `/v1/lipsync` (or configured external engine) and returns MP4 bytes. |
| `services/brand_kit.py` | Validates and stores the optional brand accent bar, name and tagline; draws poster badges. |
| `services/aigc.py` | GB 45438-2025 Annex E seven-key AIGC metadata for MP4, PNG and WAV, plus verification. |
| `services/compliance.py` | Optional CN export profile: spoken AI notice and two-second opening banner. |
| `services/watermark.py` | Spread-spectrum audio watermark embedding and detection. |
| `services/provenance.py` | Signed provenance manifests and verification for generated files. |
| `services/presenter_export.py` | Thumbnails (JPEG/PNG), per-job subtitles and ZIP export packs. |

## Presenter workflow

1. **Script.** Start from the latest assistant reply, write a script, or ask **Polish with AI** to
   draft it in one of the styles (neutral, warm, energetic, calm, storytelling, educational,
   promotional). Translation and segment proofreading are available before rendering.
2. **Voice and language.** Pick a preset voice or the persona's consented custom voice; the script
   language may be auto-detected or fixed.
3. **Framing and captions.** Choose original, 16:9 wide or 9:16 vertical framing, caption mode
   (none or burned-in), and optional brand kit.
4. **Preview.** **Preview 3s** renders only the opening excerpt (or a single segment/full segment),
   returning helpful headers such as preview text, brand-applied, spoken-notice and opening-banner
   flags.
5. **Queue.** Single clips and batches are queued as `RenderJob` rows and processed sequentially by
   the background `RenderQueue`. Jobs can be retried or deleted; finished files are published
   atomically under `~/.avatar/renders`.
6. **Inspect and export.** Ready jobs expose the MP4, a JPEG/PNG thumbnail, SRT/VTT subtitles and
   a signed manifest. **Export pack (.zip)** bundles every ready clip with its thumbnail, both
   subtitle formats, provenance manifests and an index manifest.

Relevant endpoints: `GET /api/presenter/styles`, `/scripts`, `POST /api/presenter/draft`,
`POST /api/presenter/from-source|from-file|from-audio|translate|subtitles|segments|preview`,
`POST/GET /api/presenter/jobs`, `/jobs/summary`, `/jobs/{id}`, `/retry`, `/video`, `/thumbnail`,
`/subtitles`, `/provenance`, `/export`, `/brand`, `/export`.

## Labels and metadata baked into files

Generated media passes through several independent layers; each can be verified separately.

| Layer | What it does | Where |
| --- | --- | --- |
| Visible AI label | Burned into Presenter clips, posters and public pages; persistent in Studio badges | Worker lip-sync / brand kit / UI |
| Audio watermark | Spread-spectrum mark embedded in generated audio, detectable from output | `services/watermark.py`, `WatermarkRecord` |
| Signed manifest | JSON assertions and media hash signed with the instance key, embedded in MP4 metadata and available per job | `services/provenance.py`, `GET /api/presenter/jobs/{id}/provenance` |
| AIGC metadata | GB 45438-2025 Annex E `Label`, producer, content ID, integrity code and service fields; embedded in MP4 `uuid` box, PNG `iTXt` and WAV `aigc` chunk | `services/aigc.py` |
| CN profile | Optional spoken notice `本内容由人工智能生成。` in the same voice and a two-second opening banner for new renders/previews | `services/compliance.py` |
| Public verifier | `/verify` page and API verify MP4, PNG and WAV signatures, hashes, AIGC metadata and watermark tokens | `web/src/components/VerifyPage.tsx`, `/api/verify` |

The `AVATAR_AIGC_PRODUCER` setting names the producer written into AIGC metadata (default `Avatar
self-hosted`). `AVATAR_FFMPEG_PATH` and `AVATAR_BRAND_FONT_PATH` are auto-detected when empty.

## Shares, embeds and public pages

- `ShareLink` supports read-only conversation or clip shares with optional password, expiry, view
  limit and revocation. Every share page carries an AI-generated content label.
- Visitor channels (`Channel`, `EmbedSession`) expose a text-only, origin-restricted widget that
  never reveals prompts, keys, memories, private knowledge or tools. They support CIDR allowlists,
  per-IP rate limits, concurrency caps and token rotation.
- The `/verify` page is public so anyone holding an exported file can check its provenance and
  AIGC metadata without logging into the Studio.

## Privacy and failure rules

- Deleting a persona removes its photo, voice sample, renders, memories and related rows.
- Revoking a voice clone also deletes clips rendered with it; forget-by-scope returns a receipt
  and writes an audit event.
- If lip-sync or worker is unavailable, Presenter remains usable for drafting and styling but
  rendering returns 503 / stays disabled instead of producing unlabelled output.
- Preview clips carry the same labels and metadata as full renders.
- Provenance signing keys live only in `~/.avatar/provenance.key` and are excluded from data
  archives and backups of external exports where required.
