# Language Studio

Language Studio (`/studios/language`, Work/Learning/Commerce) builds a local phrasebook and
flashcard page from your own phrase pairs.

## What works today

- Create a deck with title, target language (English, Spanish, French, German, Italian,
  Portuguese, Russian, Japanese, Korean or Chinese) and level (beginner/intermediate/advanced).
- Add phrase pairs (source, translation, optional note); remove phrases; up to 500 phrases per
  deck. Locally toggle each translation with "Reveal translation".
- **Edit deck:** **Edit deck** opens deck title, language and level fields and saves via
  `PUT /api/language/decks/{id}`; invalid language/level or an empty title → `422`. Changing the
  target language removes existing pronunciation audio for all phrases and resets their narration
  fields (title/level edits keep audio).
- **Edit phrase:** **Edit phrase** opens inline inputs for source, translation and note and saves
  via `PUT /api/language/decks/{id}/phrases/{phrase_id}`. A note-only edit keeps existing
  pronunciation audio; changing the translation removes the old local TTS file and resets the
  narration fields so it can be generated again (empty source/target → `422`).
- **Pronunciation voice:** a **Pronunciation voice (local TTS)** picker lists the voices reported
  by the local voice worker (`GET /api/voices`) and sends the chosen `voice_id` with each phrase
  narration request.
- **Optional synthetic pronunciation:** `POST .../phrases/{phrase_id}/narration` synthesizes the
  translation with the local TTS helper in the deck's language (`GET .../narration` returns WAV).
  The UI plays it with a `Synthetic speech (local TTS)` label and the note says to check
  pronunciation with a fluent speaker. The phrase card includes **Download pronunciation WAV**.
  Audio is embedded as base64 in the HTML phrasebook cards
  (clicking the player does not flip the card); removing the phrase removes its audio.
- **Practice quiz (in-app):** the **Phrase quiz** panel walks through the deck's phrases one by
  one: type the translation, **Check answer** compares it locally and case-insensitively with
  the stored translation, shows "Correct!" or the right answer, tracks the score and offers
  **Restart quiz** at the end. Nothing leaves the browser.
- **Import CSV phrases** (`POST /api/language/decks/{id}/phrases/import-csv`): paste CSV rows or
  pick a local `.csv` file in **Import CSV**; the optional header row (`source,target,note` or
  `source,translation,note`) is skipped, quoted fields and commas work, each row appends one
  phrase with a fresh `lnp-` id and existing phrases stay. Rows missing source or target → `422`,
  more than 500 phrases per deck → `422`, unknown deck → `404`.
- **Copy phrases** copies the deck title/language/level and every numbered phrase pair with its
  note as plain text to the clipboard (button changes to "Phrases copied").
- **Filter phrases:** the phrase list has a local **Filter phrases** search box matching source,
  translation or note (client-side, with a "No phrases match this filter." empty state); the quiz
  and CSV import keep using the full deck.
- **Download phrasebook JSON** (`GET .../export?format=json`): full deck JSON with phrases,
  narration fields and deck metadata.
- **Download phrasebook CSV** (`GET .../export?format=csv`): plain CSV with columns
  `source,target,note` for every phrase (useful for spreadsheets or flashcard import).
- **Download phrasebook PDF** (`GET .../export?format=pdf`): printable phrasebook with deck
  title, language, level and numbered phrase boxes (source, translation, note) plus the
  "phrases are written by you" footer.
- **Open flashcards** (`GET /api/language/decks/{id}/page`) and **Download phrasebook HTML**
  (`GET .../export?format=html`): self-contained HTML page where clicking a card reveals the
  translation, with offline **Reveal all**, **Hide all** and **Shuffle** flashcard controls
  (shuffle reorders cards locally in the browser). No external requests.
- **Honest boundary:** no automatic translation is applied (`auto_translate_available: false`);
  phrases are written by you and no cloud service is called.
- API: `GET /api/language/info`; `POST/GET /api/language/decks`; `GET/DELETE
  /api/language/decks/{id}` (`PUT` updates title/language/level); `POST .../phrases`;
  `PUT/DELETE .../phrases/{phrase_id}`;
  `GET .../page`; `GET .../export?format=html|pdf`. Data lives in `<AVATAR_HOME>/language/`.
- Tests: `backend/tests/test_language.py`, `web/src/views/studios/Language.test.tsx`.
