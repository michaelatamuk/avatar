# Clean (local audio denoise and basic separation)

Clean (`/clean`, listed under Other tools) is a local-only audio helper with three modes:

- **Reduce noise** - gentle high-pass plus a soft noise gate, for hiss and room hum.
- **Keep vocals (basic)** - mid-channel extraction from a stereo recording.
- **Remove center vocal (basic)** - center-channel cancellation for a karaoke-style instrumental.

## Local-only fallback

- The built-in filter is deterministic pure Python and reads **16-bit PCM WAV** offline (mono or
  stereo). Other formats (MP3, M4A, OGG, FLAC, WebM) are converted with local `ffmpeg`
  (`AVATAR_FFMPEG_PATH` or `ffmpeg` on PATH); without ffmpeg the API returns a clear error asking
  for WAV or local ffmpeg.
- Vocals/instrumental modes need stereo audio for the basic center-channel math; mono uploads get
  an honest 422 message instead of a fake result.
- Every clip stores the processed WAV and a WAV copy of the original side by side so the UI can
  compare them; originals are never overwritten. Labels say **Local edit** and the note explains
  that this is a basic local filter, not neural Demucs separation.
- No cloud audio service is called and a non-loopback worker URL is ignored. The UI shows
  "Using the built-in basic local filters" unless a local worker advertises a `clean` capability.
- **Local worker path:** worker `POST /v1/clean` (`audio` + `mode` = `denoise` | `vocals` |
  `instrumental`) delegates to an optional demucs engine and returns WAV; when the worker
  advertises `clean`, the backend sends the decoded WAV there and records `generator:
  worker-model` with the worker model name, falling back to the built-in filters if the worker
  is unavailable or returns invalid audio.

## API

- `GET /api/clean/info` - modes, label, local-only flag, worker status and note.
- `POST /api/clean/clips` - multipart `audio` + `mode` (`denoise`, `vocals`, `instrumental`).
- `GET /api/clean/clips` - recent clips.
- `GET /api/clean/clips/{id}` and `/original` - processed and original WAV.
- `DELETE /api/clean/clips/{id}` - remove the clip and both files.

Data lives in `<AVATAR_HOME>/clean/` (`gallery.json` and `clips/`).

## How it is wired

- Backend service: `backend/src/avatar/services/clean.py`; routes in `backend/src/avatar/api.py`.
- Web client and page: `web/src/api/clean.ts`, `web/src/views/tools/CleanTool.tsx`.
- Tests: `backend/tests/test_clean.py` and `web/src/views/tools/Clean.test.tsx`.
