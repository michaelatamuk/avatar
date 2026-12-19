# OBS overlay and virtual-camera guide

Use Avatar as a labelled AI host inside OBS Studio and feed the OBS Virtual Camera
into Zoom, Teams, Discord or a local recording. The layout ships with a baked
`AI-generated` label and a lower-third that updates over `postMessage`.

## 1. Open the transparent overlay

The overlay page is served by the Avatar API at `/overlay` (behind the same login
as Studio; point OBS at your local or tunnel URL):

```text
http://127.0.0.1:8787/overlay?name=Lyra&label=AI-generated
```

It has a transparent background, a speaking indicator and an `AI-generated` badge.

## 2. Generate an importable OBS scene

```http
GET /api/presenter/overlay-scene?studio_url=http://127.0.0.1:8787&persona_name=Lyra&label=AI-generated&width=1080&height=1920
```

The response contains:

- `scene_collection` - import via **Scene Collection -> Import** in OBS (one
  `browser_source` sized 1080x1920 or 1920x1080 with a transparent body style).
- `overlay_url` - the exact browser-source URL.
- `guide` - short setup checklist.

## 3. Drive the lower-third

From Studio or any page opened against the same origin, post a message to the
OBS browser source:

```js
window.postMessage({
  type: 'avatar-overlay',
  speaker: 'Lyra',
  text: 'Welcome to the gallery tour.',
  speaking: true,
}, '*');
```

## 4. Go live responsibly

1. Start the OBS Virtual Camera and select it as the camera in your meeting app.
2. Keep the `AI-generated` label visible for the whole session.
3. Say the spoken disclosure at the start ("This host is AI-generated").
4. Never use the overlay to impersonate a real person or a member of staff.
5. Virtual-camera / meeting presets are a guide and scene generator; no meeting
   platform credentials are handled by Avatar.
