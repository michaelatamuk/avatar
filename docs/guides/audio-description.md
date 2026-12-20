# Audio Description Studio

Audio Description Studio (`/studios/audio-description`, Access & Trust) helps make a film or clip
more accessible: upload a video, write timed description cues, export SRT and synthesize a local
narration track.

## What works today

- Upload an MP4, WebM or MOV clip (up to 25 MB) with an optional title. The video copy is stored
  locally under `<AVATAR_HOME>/audio-description/files/` and played back in the page.
- Write timed **description cues** (`start_seconds`, `end_seconds`, text). Cues are kept sorted by
  start time; edit or remove each one. Times must satisfy `0 <= start < end <= 86400`.
- **Video time helpers:** while watching the clip in the page, **Use current time** buttons under
  Start/End copy the video's current playback time into those fields (capturing a start later
  than the end bumps the end by 3 s). The same **Use current time** buttons exist on every cue
  card for retiming existing cues, and **Preview at start** seeks the video to the cue's start
  and starts playback.
- **Download SRT** - standard SubRip file built locally for the current cues.
- **Copy SRT** - fetches the current local SRT and copies it to the clipboard (button changes to
  "SRT copied"); an empty cue list or clipboard error shows an honest message.
- **Download cues CSV** (`GET .../export?format=csv`) - spreadsheet rows `order,start_seconds,
  end_seconds,text` for the current cues.
- **Download project JSON** (`GET .../export?format=json`) - full project JSON with cues, video
  metadata and narration/muxed fields.
- **Download cue sheet PDF** (`GET .../export?format=pdf`) - printable cue sheet with clocks,
  durations, cue text and the synthetic-narration / user-written-cues footer.
- **Import SRT** (`POST /api/audio-description/projects/{id}/import-srt`, JSON `srt` + `append`):
  the panel also has **Choose SRT file (optional)** to load a local `.srt`/text file into the
  textarea (read in the browser with FileReader). Import parses timestamped SRT blocks
  (`HH:MM:SS,mmm --> HH:MM:SS,mmm`, multi-line text joined) and
  appends them to existing cues sorted by start time, or replaces all cues when `append` is
  `false`. Invalid/backwards timestamps, empty files and over-100-cue results return `422`.
- **Rename project:** **Rename project** updates the project title via
  `PUT /api/audio-description/projects/{id}` (blank title → `422`); cues, narration and muxed
  renders stay untouched.
- **Stale renders are cleared:** adding, editing, removing or SRT-importing cues resets
  `narration_ready`/`muxed_ready` and deletes the old local narration WAV and muxed MP4, so the
  page never offers a track that no longer matches the cues. Re-rendering narration also clears
  the previous muxed MP4.
- **Generate narration** - each cue text is synthesized with the local TTS helper (`VoiceClient`,
  local worker or built-in demo TTS) and placed at its cue start time in a 16-bit WAV description
  track. The download link returns `<project>-narration.wav`. A **Narration voice (local TTS)**
  picker lists the voices reported by the local voice worker (`GET /api/voices`) and sends the
  chosen `voice_id` with the narration request.
- **Mux narration into MP4 (local ffmpeg):** when local ffmpeg is available, `POST
  /api/audio-description/projects/{id}/mux` mixes the narration track with the video's original
  audio (or replaces audio when the clip has none), copies the video stream and stores
  `<project>-described.mp4` (`GET .../muxed`). If local ffmpeg is missing, `GET .../info` reports
  `ffmpeg_available: false`, the UI disables the mux button with an honest note and the API
  returns a clear `422`; the narration WAV and SRT still work offline.
- If cues overlap, later narration shifts after the previous line and the note mentions it.
- No cloud service is called.

## API

- `GET /api/audio-description/info` - label, local-only flag, accepted video types and note.
- `POST /api/audio-description/projects` (multipart `video`, `title`, `duration_seconds`),
  `GET /api/audio-description/projects`, `GET/DELETE /api/audio-description/projects/{id}`.
- `GET /api/audio-description/projects/{id}/video` - stored video.
- `POST /api/audio-description/projects/{id}/cues` (JSON `start_seconds`, `end_seconds`, `text`),
  `PUT/DELETE /api/audio-description/projects/{id}/cues/{cue_id}`.
- `GET /api/audio-description/projects/{id}/srt` - SRT download.
- `POST /api/audio-description/projects/{id}/narration` (JSON `language`, `voice_id`) - render
  narration; `GET /api/audio-description/projects/{id}/narration` - WAV download.
- `POST /api/audio-description/projects/{id}/mux` - mux narration into MP4 with local ffmpeg;
  `GET /api/audio-description/projects/{id}/muxed` - download the described MP4.

## How it is wired

- Backend service: `backend/src/avatar/services/audio_description.py`; routes in
  `backend/src/avatar/api.py`, schemas in `backend/src/avatar/schemas.py`.
- Web client and page: `web/src/api/audioDescription.ts`,
  `web/src/views/studios/AudioDescriptionStudio.tsx`.
- Tests: `backend/tests/test_audio_description.py` and
  `web/src/views/studios/AudioDescription.test.tsx`.
