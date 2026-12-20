# Shorts / Clip Studio

Shorts Studio (`/studios/shorts`, Stage & Play) plans vertical clips from a long video or audio
file and renders 9:16 MP4 clips when local ffmpeg is available.

## What works today

- Upload an MP4, WebM, MOV, WAV, MP3, M4A or OGG file (up to 25 MB) with an optional title.
- Mark clips with title, start/end seconds and a caption (ordered by start time; up to 100 clips).
- **Edit clip:** each clip card has **Edit clip** (title, start/end seconds, caption) saved via
  `PUT /api/shorts/projects/{id}/clips/{clip_id}`; clips re-sort by start time after saving.
- **Preview clip** seeks the source video player to the clip start and plays it, pausing
  automatically at the clip end time.
- **Copy clip list** copies a plain-text clip list (numbered clips with start-end seconds, title
  and caption) to the clipboard; the button changes to "Clip list copied".
- **Copy captions SRT** fetches the current local captions SRT and copies it to the clipboard
  (button changes to "Captions SRT copied"); empty captions or errors show an honest message.
- **Download clips CSV** (`GET .../export?format=csv`) - spreadsheet rows `order,start_seconds,
  end_seconds,title,caption,rendered`.
- **Offline exports:** a JSON clip plan (`format: avatar-shorts-plan-v1`) and an SRT caption file
  using the clip windows on the source timeline.
- **Local transcription and clip suggestions:** `POST /api/shorts/projects/{id}/transcribe` sends
  the stored media to the local speech helper (worker STT), saves the transcript/language and
  proposes sentence-based moments (`suggestions`) with timings distributed across the media
  duration (or `len(sentences) * 4s` when duration is unknown). The UI labels them **estimated
  timing - adjust after listening** and lets you add one or all suggestions as clip markers
  (sending `suggestion_id` consumes that suggestion on the server) or **Dismiss suggestions**
  (`DELETE /api/shorts/projects/{id}/suggestions` clears pending suggestions but keeps clips and
  transcript); no
  clips are created silently. Without a local speech helper the endpoint returns `503`.
- **Import SRT captions as suggestions:** `POST /api/shorts/projects/{id}/suggestions/import-srt`
  (`{ "srt": "..." }`) parses SRT cues locally and replaces pending `suggestions` with one clip
  idea per cue (first six words as title, cue range as start/end, cue text as caption; up to 100
  cues, invalid SRT → `422`). No clips are created automatically - review them and use Add as clip.
  The panel also has **Choose SRT file (optional)** to load a local `.srt`/text file into the
  textarea in the browser (FileReader).
- **9:16 render:** `POST /api/shorts/projects/{id}/clips/{clip_id}/render` cuts the range with
  local ffmpeg, scales/crops to 1080×1920 H.264/AAC MP4 and offers a download link.
- **Honest ffmpeg state:** `GET /api/shorts/info` reports `ffmpeg_available`. Without local ffmpeg
  the render button is disabled in the UI and the API returns a clear `422` explaining that clip
  plans and SRT captions still work; it never pretends to have rendered a clip.
- No cloud service is called.

## API

`GET /api/shorts/info`; `POST/GET /api/shorts/projects` (multipart `media`, `title`,
`duration_seconds`); `GET/DELETE /api/shorts/projects/{id}`; `GET .../media`;
`POST .../clips`; `PUT/DELETE .../clips/{clip_id}`; `POST .../clips/{clip_id}/render` and
`GET .../clips/{clip_id}/render`; `GET .../export?format=json|srt`.

Data lives in `<AVATAR_HOME>/shorts/`.

## How it is wired

- Backend service: `backend/src/avatar/services/shorts.py`; routes in `backend/src/avatar/api.py`.
- Web client and page: `web/src/api/shorts.ts`, `web/src/views/studios/ShortsStudio.tsx`.
- Tests: `backend/tests/test_shorts.py` and `web/src/views/studios/Shorts.test.tsx`.
