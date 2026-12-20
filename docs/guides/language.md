# Language Studio

Language Studio (`/studios/language`, Work/Learning/Commerce) builds a local phrasebook and
flashcard page from your own phrase pairs.

## What works today

- Create a deck with title, target language (English, Spanish, French, German, Italian,
  Portuguese, Russian, Japanese, Korean or Chinese) and level (beginner/intermediate/advanced).
- Add phrase pairs (source, translation, optional note); remove phrases; up to 500 phrases per
  deck. Locally toggle each translation with "Reveal translation".
- **Open flashcards** (`GET /api/language/decks/{id}/page`) and **Download phrasebook HTML**
  (`GET .../export?format=html`): self-contained HTML page where clicking a card reveals the
  translation. No external requests.
- **Honest boundary:** no automatic translation is applied (`auto_translate_available: false`);
  phrases are written by you and no cloud service is called.
- API: `GET /api/language/info`; `POST/GET /api/language/decks`; `GET/DELETE
  /api/language/decks/{id}`; `POST .../phrases`; `DELETE .../phrases/{phrase_id}`; `GET .../page`;
  `GET .../export?format=html`. Data lives in `<AVATAR_HOME>/language/`.
- Tests: `backend/tests/test_language.py`, `web/src/views/studios/Language.test.tsx`.
