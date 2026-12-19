# Persona cards: export, import and Character Card compatibility

Avatar personas are portable as small JSON cards (plan **D6**; untrusted import hardening **J29**).
Cards carry configuration and optionally memories — **never photos, voice samples, ids, auth data
or generated media**.

## Export

- Studio: open **Edit persona → Export card**. The downloaded file is named
  `persona-<slug>.json`.
- API: `GET /api/personas/{id}/export?include_memories=true|false` (attachment JSON).

Shape (`format: "avatar-persona"`, `version: 1`):

```json
{
  "format": "avatar-persona",
  "version": 1,
  "persona": {
    "name": "Iris",
    "tagline": "Calm study coach",
    "mode": "coach",
    "language": "en",
    "system_prompt": "Be concise and kind.",
    "voice_id": "aiden",
    "has_photo": true,
    "has_custom_voice": false,
    "memories": [
      { "content": "Studies at night", "source_type": "auto", "source_quote": "I study late" }
    ]
  }
}
```

`voice_id` is empty when the persona used a custom cloned voice (clones never travel in cards).
`has_photo` / `has_custom_voice` are informational flags only.

## Import

- Studio: **Personas → Import** in the rail. Pick a `.json` file or paste JSON; a preview shows the
  detected card kind, name, mode, memory count and exactly what will be kept or stripped.
- API: `POST /api/personas/import` with the card JSON object. Returns `201` and the new
  `PersonaRead`.

**Untrusted input rules**

- A new persona and id are always generated (`is_preset` is forced to `false`); any `id`,
  `is_preset`, `photo_path`, `voice_sample_path`, `created_at` or unknown properties in the card
  are ignored.
- Values are re-validated: name 1–60 chars, tagline ≤ 120, instructions ≤ 4000, language ≤ 16,
  mode must be one of the four known modes (otherwise `companion`), `voice_id` must match
  `^[a-z0-9_-]{1,80}$` (otherwise empty; presets still work, unknown ids are rejected by the
  worker). At most **200 memories** (each ≤ 1000 chars, deduplicated; `source_type` limited to
  `manual` / `auto` / `chat`; quotes ≤ 600 chars).
- Each imported memory gets a normal provenance row, so the studio shows where it came from.
- Audit: one metadata-only `persona_imported` event (`source_format`, `mode`, `memory_count`) —
  never card text or memory contents.

**Character Card V2/V3 JSON** (`"spec": "chara_card_v2" | "chara_card_v3"` with a `data` object) is
accepted as a compatibility import:

- Kept: `name`, `description`, `personality` (mapped to persona instructions; description first,
  then `Personality: …`).
- **Stripped:** the card's own `system_prompt` override, `mes_example`, `first_mes`,
  `alternate_greetings`, `scenario`, `character_book` / lorebooks, `extensions` (regex scripts,
  embedded avatars, tool grants), `assets`, and any binary data. Nothing is executed or fetched.
- Imported as mode `companion`, tagline "Imported character card", no memories, no voice.

## Not in this slice

Character Card PNG `chara`/`ccx3` chunks, CHARX archives, shareable card links, field-level merge
into an existing persona, and team/community template galleries remain future work in
`docs/plan.md` (D6/E1).
