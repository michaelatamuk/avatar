# Feature guides

Short, task-oriented guides for optional features and contracts. For the system map start at
[ARCHITECTURE.md](../../ARCHITECTURE.md) and [docs/subsystems](../subsystems/README.md).

## Media, live calls and engines

- [Turn-taking and barge-in](turn-taking.md) - frame controller, backchannels, stop words, latency targets.
- [Streaming lip-sync and idle](streaming-lipsync.md) - FPS gate, worker pool, idle loop and shaped noise.
- [WebRTC media gateway](webrtc-gateway.md) - offer, DataChannels, pacing, PLI and standalone media process.
- [TURN and connectivity preflight](webrtc-turn.md) - short-lived credentials and transport advice.
- [Realtime-shaped adapter](realtime-adapter.md) - session/item/response events with text and local WAV.
- [WHEP read-only lanes](whep-lane.md) - watch-only playback URLs and relay path config.
- [OBS WebSocket and WHIP](obs-websocket-whip.md) - scene control and ingest settings.
- [OBS virtual camera](obs-virtual-camera.md) - overlay page and importable scene collection.
- [Meeting presence](meeting-presence.md) - labelled identity, spoken disclosure and virtual-camera kit.
- [Imagine local images](imagine.md) - local-only image generation, reference photos, worker models and `/v1/image`.
- [Animate local clips](animate.md) - local-only image-to-video, motion presets, worker models and `/v1/animate`.
- [Look local vision](look.md) - local-only image understanding, loopback vision endpoints and `/v1/vision`.
- [Sing local songs](sing.md) - local-only song generation, ACE-Step worker model, local demo melody and `/v1/sing`.
- [Sound local effects](sound.md) - local-only sound effects and ambience, text-to-audio worker model, built-in synth and `/v1/sound`.
- [Enhance local photos](enhance.md) - local upscaling and restore pass, Pillow fallback, diffusers upscaler worker and `/v1/enhance`.
- [Cutout local background removal](cutout.md) - local transparent PNG cutouts, Pillow fallback for plain backdrops and `rembg` worker `/v1/cutout`.
- [Avatar engines](avatar-engines.md) - default MuseTalk, optional external HTTP adapter, fallback.
- [Media engine option](media-engine.md) - native beta option, OpenH264 caveat, jitter/pacing scoring.

## Communication, devices and interfaces

- [Device bridge](device-bridge.md) - plush toys, robots and ESP32 speakers with offline replies and guardian limits.
- [Kiosk and WeChat bridge](kiosk-and-wechat.md) - QR/NFC kiosk sessions and legal-gated login bridge.
- [Browser automation](browser-automation.md) - isolated profiles, domain allowlists, approvals and screenshot evidence.
- [MCP sandbox](mcp-sandbox.md) - untrusted MCP servers/code tools, limits and approval tokens.
- [Human-puppet VTuber](human-puppet.md) - local webcam motion tracking, hotkeys and creator voice.
- [Desktop and mobile shells](desktop-mobile-shells.md) - Tauri 2 and Capacitor scaffolds reusing the PWA.

## Trust, safety and vertical packs

- [Wellness policy](wellness-policy.md) - claim bans, crisis escalation and state-law gating.
- [Outcome metrics](outcomes.md) - pre/post gains, next-item, retention, rater reliability, transfer.
- [Child safety](child-safety.md) - guardian dashboard, child-clone guard and under-14 consent.
- [Estate controls](estate.md) - triggers, posthumous playback and real-vs-generated labels.
- [Docent pack](docent-pack.md) - curator-approved corpus, citations, visitor report, transparency record.
- China vertical packs (tourism audio guide, vocational training, elder care) are exposed at `/api/china-packs` and described in [integrations-and-packs](../subsystems/integrations-and-packs.md#vertical-packs).

- [Desktop and mobile packaging](packaging.md) - Tauri/Capacitor build and signing checklist.
- [i18n, wording and accessibility](i18n-and-accessibility.md) - externalized copy (en/ru/zh), caregiver/guardian wording and assistive-technology audit checklist.
- [Facilitated validation](memoir-family-validation.md) - Memoir 5-family checklist, Storybook family pass, Docent venue pilot and care settings gate.
- [Studios subsystem](../subsystems/studios.md) - Memoir, Storybook, Docent and care session architecture and tests.

- [Sound local effects](sound.md) - local sound effects and ambience, worker `/v1/sound` and built-in synth.
- [Enhance](enhance.md) and [Cutout](cutout.md) - local photo tools with Pillow fallbacks and worker endpoints.
- [Music Video Studio](music-video.md) - local scene boards for Sing songs, scene images via Imagine, motion-aware GIF/MP4 preview and JSON bundle export.
- [Clean](clean.md) - local audio denoise and basic stereo vocal/instrumental separation with WAV output.
- [Tabletop Studio](tabletop.md) - local tabletop campaigns with NPC cast, dice, inventory and session notes.
- [Storyboard Studio](storyboard.md) - local script panels, Imagine artwork and HTML/PDF storyboard exports.
- [Family Archive Studio](archive.md) - local family photo shelf, labelled restore copies and HTML/PDF slideshow exports.
- [Audio Description Studio](audio-description.md) - timed video description cues, SRT export and local TTS narration track.
- [Karaoke / Cover Studio](karaoke.md) - synced LRC lyrics, basic stereo instrumental, LRC/SRT exports and consent scaffold.
- [3D Exhibit / Diorama Studio](exhibit.md) - object photos, curator approval, labelled synthetic narration and self-contained exhibit page.
- [Shorts / Clip Studio](shorts.md) - clip markers, JSON plan and SRT offline, 9:16 ffmpeg render when available.
- [Documentary / Biopic Studio](documentary.md) - real sources, labelled narration chapters, citations and HTML treatment export.
- [Visual Novel Studio](visual-novel.md) - ordered illustrated scenes, Imagine art and a self-contained playable HTML reader.
- [Language Studio](language.md) - local phrasebook decks with click-to-reveal HTML flashcards, no auto-translation.
- [Briefing / Meeting Intelligence Studio](briefing.md) - rule-based local transcript briefings with decisions, actions and questions.
- [Provenance / Media Desk Studio](mediadesk.md) - local media ledger with SHA-256, source/licence and HTML disclosure pages (not C2PA).
- [Access Studio](access.md) - rule-based easy-read draft lines, review editor and large-text HTML page.
- [Fashion / Lookbook Studio](lookbook.md) - editorial look plans, Imagine illustrations and self-contained HTML lookbook export.
- [Campaign / Ad Studio](campaign.md) - brief-driven template copy drafts per channel, HTML/JSON campaign pack, not an LLM.
- [Live Show / Stream Studio](live-show.md) - timed rundown cues with overlay text and HTML/JSON export; live control not applied.
- [Immersive Venue / Space Studio](venue.md) - guided spot walkthrough with Imagine images, access note and accessible text version.
- [Puppet Theater / Kids Play Studio](puppet.md) - gentle plays with a built-in puppet cast and a self-contained HTML play reader.
- [Choreo / Dance Studio](choreo.md) - routine sheets with moves, counts and BPM timing, HTML/JSON export; motion transfer not applied.
- [Sculpt](sculpt.md) - local 2.5D turntable GIF fallback and optional TripoSR worker `POST /v1/sculpt` for GLB models.
