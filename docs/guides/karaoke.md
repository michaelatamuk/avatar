# Karaoke / Cover Studio

Karaoke Studio (`/studios/karaoke`, Stage & Play) helps you sing along with synced lyrics and
prepare a basic local backing track.

## What works today

- Create a project from a **Sing song** or an uploaded audio file (WAV, MP3, M4A, OGG, FLAC, WebM).
- **Load lyrics from LRC, SRT or text file (optional):** a local `.lrc`/`.srt`/`.txt` file picker
  reads the file in the browser (FileReader) into the lyrics box before creating a project. SRT
  blocks (`HH:MM:SS,mmm --> ...`) are accepted too: cue timestamps become synced line starts and
  multi-line cue text is joined; a project accepts up to 200 lines.
- Paste **LRC lyrics** (`[mm:ss.xx] line`) or plain text. LRC timestamps are parsed into timed lines;
  plain lyrics get sequential 4-second timings and are marked as not synced. Up to 200 lines.
- **Basic instrumental:** when the source is a stereo 16-bit WAV, the Clean center-channel
  cancellation makes a local backing track (`instrumental_ready`); the original audio is preserved.
  Other sources play as-is and the UI says so.
- **Player:** original/instrumental toggle and timed lyric list that highlights the active line as
  the audio plays; clicking any lyric line jumps the audio to that line's start time and starts
  playback (autoplay-blocked environments are silently ignored).
- **Shift all timestamps:** **Shift all -0.5s** / **Shift all +0.5s** move every lyric line by
  half a second (clamped at 0), re-sort and save the rebuilt LRC through `PUT
  /api/karaoke/projects/{id}` - handy when a whole LRC file is slightly early or late.
- **Sync lines to playback:** each lyric line has **Sync to current time** - it reads the audio
  player's current time, moves that line there, re-sorts the lines and saves the rebuilt LRC
  through `PUT /api/karaoke/projects/{id}` so timing can be tapped while listening.
- **Edit lyrics and timing:** after creating a project, the edit panel's **Project title** input
  and **Edit lyrics and timing (LRC or plain)** box update the title and stored lyrics via
  `PUT /api/karaoke/projects/{id}` (`{ "title": ..., "lyrics": ... }`; the save button is enabled
  only when the title or lyrics changed),
  re-parses timestamps and refreshes the player lines; LRC timestamps are kept as synced, plain
  text falls back to 4-second line spacing.
- **Copy LRC** fetches the current local LRC file and copies it to the clipboard (button changes
  to "LRC copied"); empty lyrics or errors show an honest message.
- **Exports:** LRC (`[ti:...]` + `[mm:ss.xx]lines`), SRT with line-to-line timings, a
  printable lyric sheet PDF (`...?format=pdf`) with timestamps and the no-cover-conversion footer,
  and full project JSON (`...?format=json`).
- **AI cover vocal:** with recorded consent and a local voice-conversion worker advertising
  `voice_convert`, **Generate AI cover vocal** calls `POST /api/karaoke/projects/{id}/cover`
  (worker `POST /v1/voice/convert`), stores `cover.wav`, and shows an **AI cover** audio player
  and **Download AI cover WAV** link. Without consent or the worker the button is disabled with
  an honest message and the API returns `422`; withdrawing consent deletes the cover file.
- **Consent scaffold:** a consent checkbox is stored per project and can be toggled in the UI.
- **Honest boundary:** AI cover voice conversion needs a local voice-conversion worker (RVC /
  Seed-VC) and explicit consent; without the worker it stays disabled, so no synthetic cover vocal is
  claimed. The project note and UI say this plainly.

## API

- `GET /api/karaoke/info` - label, local-only flag, `conversion_available: false`, note.
- `POST /api/karaoke/projects` (multipart `title`, `lyrics`, `consent_confirmed`, `song_id`, `audio`).
- `GET /api/karaoke/projects`, `GET/PUT/DELETE /api/karaoke/projects/{id}`.
- `GET /api/karaoke/projects/{id}/audio`, `/instrumental`.
- `GET /api/karaoke/projects/{id}/export?format=lrc|srt|pdf`.

Data lives in `<AVATAR_HOME>/karaoke/`.

## How it is wired

- Backend service: `backend/src/avatar/services/karaoke.py`; routes in `backend/src/avatar/api.py`.
- Web client and page: `web/src/api/karaoke.ts`, `web/src/views/studios/KaraokeStudio.tsx`.
- Tests: `backend/tests/test_karaoke.py` and `web/src/views/studios/Karaoke.test.tsx`.
