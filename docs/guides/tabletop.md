# Game Master / Tabletop Studio

Game Master / Tabletop Studio (`/studios/tabletop`) makes the existing local tabletop backend
available as a full studio page. It is local-first: campaign data stays under
`<AVATAR_HOME>/tabletop/campaigns.json`, dice rolls use `secrets.SystemRandom`, and no per-line
cloud calls are made.

## What you can do

- Create a campaign with a name and up to six NPC presets (innkeeper, guard captain, village
  elder, travelling merchant, rival adventurer). Each NPC card shows role, traits, a story hook
  and a voice hint.
- **Game master turn (`POST /api/tabletop/campaigns/{id}/turn`)**: choose an NPC, type a
  player action, and get a short in-character NPC reply saved as a `gm` log entry. With a real
  configured LLM the reply is generated locally/through your configured model; otherwise a
  deterministic demo GM reply (NPC name + action + preset hook) is returned and labelled
  `source: demo`. Empty actions return `422`, missing campaigns `404`.
- Roll local dice with notation like `d20`, `2d6+3` or `4d6kh3` (keep highest) with an optional
  label such as "Stealth check"; rolls append to the campaign log.
- Track shared party inventory: add or remove items with quantity and an optional note.
- Keep session notes with an optional title.
- Delete a campaign when the story is over.
- **Remove note:** each note in Session notes has **Remove note**
  (`DELETE /api/tabletop/campaigns/{id}/notes/{note_id}`); removing a missing note returns `404`.
- **Edit campaign:** **Edit campaign** renames the campaign via
  `PUT /api/tabletop/campaigns/{id}` (`{ "name": ... }`, max 100 chars; blank → `422`); cast,
  inventory, notes and log stay unchanged.
- **Copy recap (Markdown)** copies the same local Markdown recap (cast, inventory, notes, log)
  to the clipboard and changes the label to "Recap copied".
- **Download recap JSON** (`GET /api/tabletop/campaigns/{id}/export?format=json`) - full
  campaign JSON with cast, inventory, notes and log.
- **Download recap PDF** (`GET /api/tabletop/campaigns/{id}/export?format=pdf`) - printable
  session recap with cast, inventory, notes and the last 20 dice rolls, footer noting the local
  storage and no per-line cloud calls.
- Download a Markdown session recap (cast, inventory, notes and log) built locally from the
  campaign sheet — no server round-trip.

## API (already provided by the backend)

- `GET /api/tabletop/npcs` - NPC presets and rules note.
- `POST /api/tabletop/campaigns`, `GET /api/tabletop/campaigns`,
  `GET/DELETE /api/tabletop/campaigns/{id}`.
- `POST /api/tabletop/campaigns/{id}/roll` - roll dice and append to the log.
- `POST /api/tabletop/campaigns/{id}/inventory` - `add` or `remove` items.
- `POST /api/tabletop/campaigns/{id}/notes` - add a session note.

## How it is wired

- Backend service: `backend/src/avatar/services/tabletop.py`; routes in `backend/src/avatar/api.py`.
- Web client and page: `web/src/api/tabletop.ts`,
  `web/src/views/studios/TabletopStudio.tsx`, styles in `web/src/styles/apps.css`.
- Test: `web/src/views/studios/Tabletop.test.tsx` (campaign flow with dice, inventory and notes).
