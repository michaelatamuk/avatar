# Music Video Studio

Music Video Studio (`/studios/music-video`) helps you plan a music video from a song or from
lyrics: one scene card per lyric beat, optional local scene artwork and a downloadable scene
board JSON bundle. Everything runs on this machine.

## What works today

- Create a project with a title, an optional Sing song (snapshot of title, style and audio URL),
  an optional performer persona, a default scene style and lyrics or scene beats (one per line).
- `[Verse]`, `[Chorus]`, `[Bridge]` or similar bracketed headers set the scene section for the
  following lines. Without lyrics the studio creates a four-scene outline (Verse 1, Chorus,
  Verse 2, Finale), up to 8 scenes.
- Edit each scene's prompt, style (Cinematic, Neon, Poster, Portrait, Watercolor), motion hint
  (Still frame, Slow pan, Slow zoom) and duration (2-12 seconds). Add or remove scenes.
- Generate a scene image with the Imagine service: a local diffusers worker when available,
  otherwise the built-in deterministic Pillow demo renderer. Each image carries the
  `AI-generated` label. The scene card shows whether it came from the local image model or the
  local demo renderer.
- Download the scene board as JSON (`GET /api/music-video/projects/{id}/bundle`). The bundle note
  states plainly that MP4 render/mux is not applied yet.

## API

- `GET /api/music-video/presets` - styles, motions, labels and the local-only note.
- `POST /api/music-video/projects` - create a project from title, optional `song_id`,
  `persona_id`, `lyrics` and `style`.
- `GET /api/music-video/projects`, `GET/PUT/DELETE /api/music-video/projects/{id}`.
- `POST /api/music-video/projects/{id}/scenes`,
  `PUT/DELETE /api/music-video/projects/{id}/scenes/{scene_id}`.
- `POST /api/music-video/projects/{id}/scenes/{scene_id}/image` - draw the scene with Imagine.
- `GET /api/music-video/projects/{id}/bundle` - download the scene board JSON.

Data lives in `<AVATAR_HOME>/music-video/projects.json`; scene PNGs live in the shared Imagine
gallery. No cloud service is called.

## How it is wired

- Backend service: `backend/src/avatar/services/music_video.py`.
- API routes and schemas: `backend/src/avatar/api.py`, `backend/src/avatar/schemas.py`.
- Web client and page: `web/src/api/musicVideo.ts`,
  `web/src/views/studios/MusicVideoStudio.tsx`, styles in `web/src/styles/apps.css`.
- Tests: `backend/tests/test_music_video.py` and
  `web/src/views/studios/MusicVideo.test.tsx`.
