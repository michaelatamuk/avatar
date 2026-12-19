# Virtual-camera and meeting presence kit

Use Avatar as a clearly labelled AI participant in Zoom, Microsoft Teams, Discord
or Google Meet through the OBS Virtual Camera. The kit combines the transparent
`/overlay` scene with a meeting identity card, spoken disclosure and step-by-step
setup guidance.

## 1. List meeting presets

```http
GET /api/presenter/meeting-presets
```

Each preset lists the platform, the `OBS Virtual Camera` source, setup steps and a
disclosure template. Every preset requires both a visible AI label and a spoken
disclosure.

## 2. Build a meeting kit

```http
GET /api/presenter/meeting-kit?studio_url=http://127.0.0.1:8787&platform=zoom&persona_name=Lyra&label=AI-generated
```

The response includes:

- `meeting_identity.display_name` - labelled identity such as `Lyra (AI-generated)`.
- `meeting_identity.spoken_disclosure` - the sentence to say before the first reply.
- `meeting_identity.identity_flows` - join, disclose, stay labelled, leave.
- `scene_collection` - importable OBS Scene Collection with the browser overlay.
- `steps` / `guide` - platform steps plus overlay tips.

## 3. Meeting flow

1. Import the `scene_collection` in OBS and confirm the overlay label is visible.
2. Start OBS Virtual Camera and pick it as the camera in the meeting app.
3. Set the meeting display name to the labelled AI identity.
4. Say the spoken disclosure before your first reply.
5. Ask for consent before recording or transcribing, and stop the virtual camera
   when the meeting ends.

Never use the avatar to impersonate a real person, colleague or official. The kit
is a local guide and scene generator; it handles no meeting-platform credentials.
