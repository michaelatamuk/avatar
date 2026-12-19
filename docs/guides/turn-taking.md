# Turn-taking and barge-in

`services/turn_taking.py` provides a deterministic frame-based turn controller for
the live-call protocol (`32 ms` frames, `300 ms` pre-roll, `200 ms` stop window,
`30 s` utterance cap). It ships as an always-available energy/confidence fallback;
optional ONNX turn models can be added behind the same API later.

## Behaviour

- Thresholds: `0.70` while idle, `0.85` while the assistant is speaking and
  during the `300 ms` echo tail after assistant audio stops.
- `TurnTakingController.feed(level, assistant_speaking=...)` emits `idle`,
  `speech_start`, `speech`, `speech_end`, `max_utterance` or `discard`.
- A speech start while the assistant is speaking is a barge-in: it advances the
  epoch, cancels the current turn and `interrupted_transcript(prefix)` appends
  `[Interrupted by user]` to the heard assistant prefix.
- `is_pure_backchannel(text)` filters short acknowledgements (`mm-hmm`, `okay`,
  `yeah`, ...); `contains_stop_word(text)` honours `stop`, `wait`, `cancel`,
  `pause`, `quiet`, `enough`.

## Endpoints

- `GET /api/live/turn-taking/config` - thresholds, windows, stop words,
  backchannels and model fallback note.
- `POST /api/live/turn-metrics` with `{"latencies_ms": [900, 1100, ...]}` records
  stop-to-speech samples and publishes `p50_ms`, `p95_ms`, `mean_ms` against the
  `p50 < 1200 ms` target.
- `GET /api/live/turn-metrics` returns the published summary and current config.
