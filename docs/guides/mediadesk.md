# Provenance / Media Desk Studio

Media Desk (`/studios/provenance`, Access & Trust) is a local intake ledger and disclosure page
builder for incoming media.

## What works today

- Register any file with title, creator, source, licence, notes and an explicit **disclosure
  status** (Unknown / not stated, Human-made, AI-generated, AI-assisted).
- The service stores a local copy, computes **SHA-256**, records bytes/media type and keeps the
  record in `<AVATAR_HOME>/provenance/`; update title/creator/source/licence/notes/status or
  delete a record (deleting removes the stored copy).
- **Edit record details:** **Edit record details** opens fields for record title, creator,
  licence, source and notes plus disclosure status; **Save details** sends
  `PUT /api/provenance/records/{id}` (blank title blocks saving, hash and stored file stay
  untouched). The quick **Save status** control remains for status-only updates.
- **Filter ledger:** the ledger list has a local **Filter ledger** search box matching title,
  creator, source, licence, disclosure title, original filename or SHA-256 (purely client-side;
  the selected record and details stay open).
- **Copy SHA-256:** the selected record's details include a **Copy SHA-256** button that copies
  the hash to the clipboard (the button changes to "SHA-256 copied" until another record is
  selected); failures show an honest error instead of claiming success.
- **Download ledger CSV** (`GET /api/provenance/ledger.csv`) exports every ledger record (oldest
  first) with id, title, creator, source, licence, disclosure status/title, original filename,
  media type, bytes, SHA-256 and timestamps - a plain local CSV, not a signature.
- **Download disclosure JSON** (`GET .../export?format=json`) exports the full record JSON
  (metadata, disclosure status/title, SHA-256, file URL and timestamps); aliases stay local.
- **Download disclosure PDF** (`GET .../export?format=pdf`) exports a printable disclosure record
  with title, disclosure status badge, creator/source/licence, filename, media type, size,
  SHA-256, timestamps and notes, plus the "not a C2PA signature" footer.
- **Verify file hash** (`POST /api/provenance/records/{id}/verify`) re-hashes the stored local
  ledger copy and compares it with the recorded SHA-256, returning
  `{ file_present, matches, expected_sha256, actual_sha256, note }`; the UI shows a green
  confirmation or a mismatch warning with the actual hash. This checks the local copy only -
  it is still not a signature.
- **Open disclosure page** / **Download disclosure HTML** render a self-contained page with the
  badge for the disclosure status, metadata table, SHA-256 hash and notes. No external requests.
- **Honest boundary:** this is a local ledger and disclosure page, **not a C2PA signature**
  (`c2pa_signed: false`) and it does not independently prove authorship. No cloud service is
  called.
- Existing presenter provenance/C2PA code remains in `backend/src/avatar/services/provenance.py`;
  this studio lives in `media_desk.py`.
- Tests: `backend/tests/test_provenance.py`, `web/src/views/studios/MediaDesk.test.tsx`.
