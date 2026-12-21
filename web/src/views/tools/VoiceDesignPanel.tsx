import { useEffect, useState } from 'react';
import {
  createVoiceDesign,
  renderVoiceDesign,
  voiceDesignInfo,
  voiceDesignVoices,
  type SavedVoiceDesign,
  type VoiceDesignPreset,
  type VoiceDesignRenderRecord,
  type VoiceDirection,
} from '../../api/voiceDesign';

const FALLBACK_PRESETS: VoiceDesignPreset[] = [
  {
    id: 'calm-narrator',
    name: 'Calm narrator',
    description: 'Relaxed, even storyteller with gentle pacing.',
    voice_id: 'serena',
    default_direction: 'calm',
  },
  {
    id: 'warm-storyteller',
    name: 'Warm storyteller',
    description: 'Close, friendly voice for cosy stories and memoirs.',
    voice_id: 'vivian',
    default_direction: 'warm',
  },
  {
    id: 'bright-host',
    name: 'Bright host',
    description: 'Upbeat, clear presenter for promos and explainers.',
    voice_id: 'aiden',
    default_direction: 'excited',
  },
  {
    id: 'deep-documentary',
    name: 'Deep documentary',
    description: 'Measured, steady narrator for documentaries.',
    voice_id: 'ryan',
    default_direction: 'calm',
  },
];

const FALLBACK_DIRECTIONS: VoiceDirection[] = [
  { id: 'calm', title: 'Calm', description: 'Steady, relaxed pacing and soft delivery.' },
  { id: 'warm', title: 'Warm', description: 'Friendly, close and reassuring.' },
  { id: 'excited', title: 'Excited', description: 'Bright, energetic and quick.' },
  { id: 'whisper', title: 'Whisper', description: 'Hushed, intimate and quiet.' },
  { id: 'dramatic', title: 'Dramatic', description: 'Slower with deliberate pauses and weight.' },
];

const FALLBACK_NOTE =
  'Saved voice designs are stored locally and need no model weights; per-line acting/direction falls back to the default TTS with direction ignored when a directed-TTS model is absent.';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function VoiceDesignPanel({ compact = false }: { compact?: boolean }) {
  const [presets, setPresets] = useState<VoiceDesignPreset[]>(FALLBACK_PRESETS);
  const [directions, setDirections] = useState<VoiceDirection[]>(FALLBACK_DIRECTIONS);
  const [infoNote, setInfoNote] = useState(FALLBACK_NOTE);
  const [directionNote, setDirectionNote] = useState(
    'direction not applied by local TTS; needs local directed-TTS model',
  );
  const [voices, setVoices] = useState<SavedVoiceDesign[]>([]);
  const [selectedVoiceId, setSelectedVoiceId] = useState('');
  const [preset, setPreset] = useState('calm-narrator');
  const [direction, setDirection] = useState('calm');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [text, setText] = useState('');
  const [rendering, setRendering] = useState(false);
  const [result, setResult] = useState<VoiceDesignRenderRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    voiceDesignInfo()
      .then((data) => {
        if (cancelled) return;
        if (data.presets?.length) {
          setPresets(data.presets);
          setPreset((current) =>
            data.presets.some((item) => item.id === current)
              ? current
              : (data.presets[0]?.id ?? current),
          );
        }
        if (data.directions?.length) {
          setDirections(data.directions);
          setDirection((current) =>
            data.directions.some((item) => item.id === current)
              ? current
              : (data.directions[0]?.id ?? current),
          );
        }
        if (data.note) setInfoNote(data.note);
        if (data.direction_note) setDirectionNote(data.direction_note);
      })
      .catch(() => {
        // Keep static presets/directions; saving and rendering still hit the local backend.
      });
    voiceDesignVoices()
      .then((data) => {
        if (!cancelled) setVoices(data.voices ?? []);
      })
      .catch(() => {
        // No saved designs yet or endpoint unavailable; presets still work.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedVoice = voices.find((item) => item.id === selectedVoiceId) ?? null;
  const selectedPreset = presets.find((item) => item.id === preset) ?? null;

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      const payload: { name: string; preset: string; direction: string; description?: string } = {
        name: name.trim(),
        preset,
        direction,
      };
      if (description.trim()) payload.description = description.trim();
      const created = await createVoiceDesign(payload);
      setVoices((previous) => [created, ...previous]);
      setSelectedVoiceId(created.id);
      setName('');
      setDescription('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  async function handleRender(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim() || rendering) return;
    setRendering(true);
    setError(null);
    try {
      const payload = selectedVoiceId
        ? { text: text.trim(), voice_design_id: selectedVoiceId, direction }
        : { text: text.trim(), preset, direction };
      setResult(await renderVoiceDesign(payload));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setRendering(false);
    }
  }

  return (
    <section
      className={`creator-card voice-design-panel${compact ? ' is-compact' : ''}`}
      aria-label="Voice design"
    >
      <p className="eyebrow">Wave 3 - Voice Design / Direct</p>
      <h2>Design a voice and direct a line</h2>
      <p className="field-hint">{infoNote}</p>
      <p className="creator-note" role="status">
        <span className="imagine-badge">Direction note</span> {directionNote}.
      </p>

      <form className="creator-form" onSubmit={(event) => void handleSave(event)}>
        <label className="field">
          <span className="field-label">Saved voice design</span>
          <select
            aria-label="Saved voice design"
            value={selectedVoiceId}
            onChange={(event) => {
              const id = event.target.value;
              setSelectedVoiceId(id);
              const found = voices.find((item) => item.id === id);
              if (found) {
                setPreset(found.preset);
                setDirection(found.direction);
              }
            }}
          >
            <option value="">Use a preset instead</option>
            {voices.map((voice) => (
              <option key={voice.id} value={voice.id}>
                {voice.name}
              </option>
            ))}
          </select>
          {selectedVoice && (
            <span className="field-hint">
              {selectedVoice.preset_title ?? selectedVoice.preset} -{' '}
              {selectedVoice.direction_title ?? selectedVoice.direction}
              {selectedVoice.description ? ` - ${selectedVoice.description}` : ''}
            </span>
          )}
        </label>
        <div className="creator-form-row">
          <label className="field">
            <span className="field-label">Voice preset</span>
            <select
              aria-label="Voice preset"
              value={preset}
              onChange={(event) => setPreset(event.target.value)}
            >
              {presets.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            {selectedPreset && <span className="field-hint">{selectedPreset.description}</span>}
          </label>
          <label className="field">
            <span className="field-label">Delivery direction</span>
            <select
              aria-label="Delivery direction"
              value={direction}
              onChange={(event) => setDirection(event.target.value)}
            >
              {directions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span className="field-label">Voice design name</span>
          <input
            aria-label="Voice design name"
            value={name}
            maxLength={80}
            placeholder="e.g. Bedtime narrator"
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="field">
          <span className="field-label">Voice description (optional)</span>
          <input
            aria-label="Voice description"
            value={description}
            maxLength={300}
            placeholder="e.g. slow, gentle bedtime reading"
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        <div className="creator-actions">
          <button type="submit" className="secondary-button" disabled={saving || !name.trim()}>
            {saving ? 'Saving locally...' : 'Save voice design'}
          </button>
        </div>
      </form>

      <form className="creator-form" onSubmit={(event) => void handleRender(event)}>
        <label className="field">
          <span className="field-label">Text to speak</span>
          <textarea
            aria-label="Text to speak"
            rows={3}
            value={text}
            maxLength={2000}
            placeholder="e.g. Welcome to the evening story."
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <div className="creator-actions">
          <button type="submit" className="primary-button" disabled={rendering || !text.trim()}>
            {rendering ? 'Rendering locally...' : 'Render voice'}
          </button>
        </div>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {result && (
        <div className="scan-result" aria-label="Voice design result">
          <div className="creator-result-head">
            <div>
              <strong>
                {result.voice_design_name ?? result.preset_title} - {result.direction_title}
              </strong>
              <p className="field-hint">
                Voice: {result.voice_id} - {(result.bytes / 1024).toFixed(1)} KB - WAV
              </p>
            </div>
            <span className="imagine-badge">{result.label}</span>
          </div>
          <audio controls src={result.audio_url} aria-label="Voice design audio" />
          <p className="creator-note">{result.note}</p>
          <div className="creator-actions">
            <a
              className="secondary-button"
              href={result.download_url}
              download={`${result.id}.wav`}
            >
              Download WAV
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
