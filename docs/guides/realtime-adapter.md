# Realtime-shaped event adapter

A local-first event contract for text and optional local WAV audio. It keeps the
local voice worker as the default and lets cloud or self-hosted realtime fallbacks
be added behind the same session and event shapes.

## Contract

`GET /api/realtime/config` lists supported events. A client:

1. Creates a session: `POST /api/realtime/sessions` with `model`, `voice`,
   `instructions` and optional `modalities` (`["text"]` or `["text","audio"]`).
2. Sends client events to `POST /api/realtime/sessions/{id}/events`:
   - `session.update` - update `voice`, `instructions` or `modalities`;
   - `conversation.item.create` - append a user/assistant message item with
     `input_text`/`text` parts;
   - `response.create` - run the local LLM and return server events;
   - `response.cancel` - returns a `no_active_response` error for synchronous turns.
3. Receives server events in the response: `response.created`,
   `response.output_item.added`, `response.content_part.added`,
   `response.text.delta`/`done`, optional `response.audio.delta`/`done` (base64 WAV
   from the local voice worker), `response.content_part.done`,
   `response.output_item.done` and `response.done`.
4. Closes the session: `DELETE /api/realtime/sessions/{id}`.

Raw microphone audio events are rejected; record audio through the WebSocket PCM
live-call lane or send text items to this adapter. Provider adapters can implement
the same event contract server-side while local Qwen3-TTS remains the default.
