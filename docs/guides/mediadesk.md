# Provenance / Media Desk Studio

Media Desk (`/studios/provenance`, Access & Trust) is a local intake ledger and disclosure page
builder for incoming media.

## What works today

- Register any file with title, creator, source, licence, notes and an explicit **disclosure
  status** (Unknown / not stated, Human-made, AI-generated, AI-assisted).
- The service stores a local copy, computes **SHA-256**, records bytes/media type and keeps the
  record in `<AVATAR_HOME>/provenance/`; update title/creator/source/licence/notes/status or
  delete a record (deleting removes the stored copy).
- **Open disclosure page** / **Download disclosure HTML** render a self-contained page with the
  badge for the disclosure status, metadata table, SHA-256 hash and notes. No external requests.
- **Honest boundary:** this is a local ledger and disclosure page, **not a C2PA signature**
  (`c2pa_signed: false`) and it does not independently prove authorship. No cloud service is
  called.
- Existing presenter provenance/C2PA code remains in `backend/src/avatar/services/provenance.py`;
  this studio lives in `media_desk.py`.
- Tests: `backend/tests/test_provenance.py`, `web/src/views/studios/MediaDesk.test.tsx`.
