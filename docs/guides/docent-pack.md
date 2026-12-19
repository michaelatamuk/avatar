# Curator Docent Pack

A local-first pack for museums, galleries and cultural sites. Answers come only
from a curator-approved corpus and always carry staff-visible citations and an
AI/fictional-character label.

## Setup

1. Set the pack metadata: `PUT /api/docent/pack` with `title`, `venue`, `curator_name`.
2. Add corpus entries: `POST /api/docent/corpus` with `question`, `answer`,
   `source_title`, optional `source_url`, and `curator_name`. New entries start
   unapproved and are never used for answers.
3. A curator approves each entry: `POST /api/docent/corpus/{item_id}/approve`
   with `curator_name`. The approver and timestamp are stored and shown in citations.

## Asking and reporting

- `POST /api/docent/ask` matches the visitor question against approved entries only.
  Matched answers include `citations` (`source_title`, `source_url`, `approved_by`),
  `fictional_character_label` ("Fictional AI docent - not real staff or a real person")
  and `ai_label` ("AI-generated"). When nothing matches, the docent says it does not
  have a curator-approved answer and asks the visitor to speak to staff.
- `GET /api/docent/report` returns local top visitor questions, answered/unanswered
  counts and corpus approval counts.
- `GET /api/docent/transparency` returns an exportable ATRS-style transparency record:
  fictional-character label, AI disclosure, curator review counts, sources, offline
  LAN flag, "data_leaves_site": false and the top visitor questions.
- `GET /api/docent/entry?studio_url=https://venue.example` returns the entry URL,
  QR payload and an NFC NDEF URI record for tags and printed posters.

Everything runs locally on the LAN; no visitor question leaves the venue.
