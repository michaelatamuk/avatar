# Sculpt (local 2.5D turntable and GLB models)

Sculpt (`/sculpt`, listed under Other tools) creates a preview or a 3D model from one photo.
Everything runs on this machine.

## Modes

- **2.5D turntable preview** - built-in deterministic Pillow renderer: 16 frames of a card-flip
  turntable with a soft shadow, burned-in label `Local demo 2.5D turntable - not a 3D mesh` and
  an honest note. No worker or GPU is needed. The original photo is stored untouched and the
  result is an animated GIF (360×360).
- **3D model (GLB)** - uses the optional local worker `POST /v1/sculpt` (TripoSR by default,
  `AVATAR_WORKER_SCULPT_MODEL`). Returns a real GLB mesh (`model/gltf-binary`) with the label
  `AI-generated 3D`. Without the local worker the mode is disabled in the UI with an honest
  "needs local worker" note; the backend rejects it with a 422 explanation instead of faking a
  mesh.

A non-loopback `AVATAR_WORKER_URL` is ignored, so photos never leave this machine. No cloud 3D
service is called.

## API

- `GET /api/sculpt/info` - modes, worker status, `model_available`, local-only note.
- `POST /api/sculpt/models` (multipart `image`, `mode=turntable|model`) - create a preview/model.
- `GET /api/sculpt/models`, `GET /api/sculpt/models/{id}` - gallery / record.
- `GET /api/sculpt/models/{id}/file` - GIF or GLB download.
- `GET /api/sculpt/models/{id}/original` - untouched original PNG.
- `DELETE /api/sculpt/models/{id}` - remove record and files.

Data lives in `<AVATAR_HOME>/sculpt/` (`gallery.json` and `files/`).

## Worker setup (optional GLB mode)

Install the TripoSR project into the worker virtual environment so `tsr` is importable, plus the
worker `sculpt` extra (`torch`, `trimesh`, `Pillow`). Then set `AVATAR_WORKER_SCULPT_BACKEND=triposr`
(default) and optionally `AVATAR_WORKER_SCULPT_MODEL`. Set the backend to `none` to disable GLB
generation while keeping health reporting honest.

## How it is wired

- Backend service: `backend/src/avatar/services/sculpt.py`; routes in `backend/src/avatar/api.py`.
- Worker engine/endpoint: `SculptEngine` in `worker/src/avatar_worker/engines.py`,
  `POST /v1/sculpt` in `worker/src/avatar_worker/app.py`.
- Web client and page: `web/src/api/sculpt.ts`, `web/src/views/tools/SculptTool.tsx`.
- Tests: `backend/tests/test_sculpt.py`, `worker/tests/test_worker_api.py` (`test_sculpt_*`) and
  `web/src/views/tools/Sculpt.test.tsx`.
