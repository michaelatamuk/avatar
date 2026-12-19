import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  createSoundClip,
  deleteSoundClip,
  soundCatalog,
  soundClipBlob,
  soundClips,
  type SoundCatalog,
  type SoundClip,
  type SoundPreset,
} from '../../api/sound';
import { Icon } from '../../ui/Icon';
import { triggerBlobDownload } from '../studios/utils';

const FALLBACK_PRESETS: SoundPreset[] = [
  {
    id: 'rain',
    title: 'Rain on a roof',
    description: 'Steady rain with soft distant rumble.',
    prompt: 'gentle steady rain on a roof, soft distant thunder',
  },
  {
    id: 'wind',
    title: 'Wind in trees',
    description: 'Calm outdoor wind through leaves.',
    prompt: 'soft wind through leaves, calm outdoor ambience',
  },
  {
    id: 'footsteps',
    title: 'Footsteps',
    description: 'Slow steps on a wooden floor.',
    prompt: 'slow footsteps on a wooden floor',
  },
  {
    id: 'chime',
    title: 'Chimes',
    description: 'Gentle bright wind chimes.',
    prompt: 'gentle wind chimes, bright sparkling tones',
  },
  {
    id: 'hum',
    title: 'Room hum',
    description: 'Warm low engine hum.',
    prompt: 'warm low spaceship engine hum, steady ambience',
  },
  {
    id: 'celebration',
    title: 'Celebration',
    description: 'Short bright fanfare with sparkles.',
    prompt: 'short bright fanfare with sparkles and claps',
  },
];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function SoundStudio() {
  const [catalog, setCatalog] = useState<SoundCatalog | null>(null);
  const [clips, setClips] = useState<SoundClip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState(FALLBACK_PRESETS[0].prompt);
  const [preset, setPreset] = useState('rain');
  const [duration, setDuration] = useState(5);
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([soundCatalog(), soundClips()])
      .then(([catalogData, clipData]) => {
        if (cancelled) return;
        setCatalog(catalogData);
        setClips(clipData.clips);
        setSelectedId((current) => current ?? clipData.clips[0]?.id ?? null);
        if (catalogData.durations.length && !catalogData.durations.includes(5)) {
          setDuration(catalogData.durations[0]);
        }
      })
      .catch((caught) => {
        if (!cancelled) setError(errorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selected = useMemo(
    () => clips.find((clip) => clip.id === selectedId) ?? null,
    [clips, selectedId],
  );
  const presets = catalog?.presets?.length ? catalog.presets : FALLBACK_PRESETS;
  const durations = catalog?.durations?.length ? catalog.durations : [3, 5, 10];
  const activePreset = presets.find((item) => item.id === preset) ?? null;
  const presetDescription = activePreset?.description ?? '';

  useEffect(() => {
    setActionError(null);
    setStatusMessage(null);
  }, [selected?.id]);

  function handlePresetChange(presetId: string) {
    setPreset(presetId);
    const chosen = presets.find((item) => item.id === presetId);
    if (chosen) setPrompt(chosen.prompt);
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    const cleaned = prompt.trim();
    if (creating || !cleaned) return;
    setCreating(true);
    setError(null);
    setActionError(null);
    setStatusMessage(null);
    try {
      const clip = await createSoundClip({
        title: title.trim(),
        prompt: cleaned,
        preset: activePreset && activePreset.prompt === cleaned ? preset : '',
        duration,
      });
      setClips((previous) => [clip, ...previous]);
      setSelectedId(clip.id);
      setTitle('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(clipId: string) {
    setError(null);
    setActionError(null);
    setStatusMessage(null);
    try {
      await deleteSoundClip(clipId);
      const remaining = clips.filter((clip) => clip.id !== clipId);
      setClips(remaining);
      if (selectedId === clipId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleDownload() {
    if (!selected) return;
    setActionError(null);
    setStatusMessage(null);
    try {
      const blob = await soundClipBlob(selected.id);
      triggerBlobDownload(blob, `avatar-sound-${selected.id}.wav`);
      setStatusMessage('Sound downloaded.');
    } catch (caught) {
      setActionError(errorMessage(caught));
    }
  }

  return (
    <div className="creator-studio sound-studio">
      <header className="studios-view-head">
        <p className="eyebrow">Sound · Avatar Apps</p>
        <h1>Give your scene a sound.</h1>
        <p className="studios-shelf-sub">
          Pick a preset or describe what should be heard — rain, wind, footsteps, chimes, a room
          hum or a celebration. Everything is synthesized on this machine.
        </p>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="field-hint">Opening Sound…</p>}

      <div className="creator-grid imagine-grid">
        <section className="creator-card" aria-label="Sound form">
          <p className="eyebrow">Step 1</p>
          <h2>Describe the sound</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Sound preset</span>
              <select value={preset} onChange={(event) => handlePresetChange(event.target.value)}>
                {presets.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
            {presetDescription && <p className="field-hint">{presetDescription}</p>}

            <label className="field">
              <span className="field-label">Describe the sound</span>
              <textarea
                rows={3}
                value={prompt}
                maxLength={400}
                placeholder="e.g. gentle rain on a tin roof"
                onChange={(event) => setPrompt(event.target.value)}
                required
              />
            </label>

            <div className="creator-form-row">
              <label className="field">
                <span className="field-label">Clip title (optional)</span>
                <input
                  type="text"
                  value={title}
                  maxLength={120}
                  placeholder="e.g. Night rain"
                  onChange={(event) => setTitle(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Duration</span>
                <select
                  value={duration}
                  onChange={(event) => setDuration(Number(event.target.value))}
                >
                  {durations.map((value) => (
                    <option key={value} value={value}>
                      {value} seconds
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <p className="creator-note">
              {catalog?.note ??
                'Sound runs only on this machine with a local audio worker or the built-in local synthesizer. No cloud audio service is called.'}
            </p>

            <div className="creator-actions">
              <button type="submit" className="primary-button" disabled={creating || !prompt.trim()}>
                {creating ? 'Synthesizing locally…' : 'Create sound'}
              </button>
              <Link className="text-button" to="/apps">
                All apps
              </Link>
            </div>
          </form>
        </section>

        <section className="creator-card creator-result sound-result-card" aria-label="Sound result">
          <div className="creator-result-head">
            <div>
              <p className="eyebrow">Step 2</p>
              <h2>Your sound</h2>
            </div>
            {selected && <span className="imagine-badge imagine-badge-ai">{selected.label}</span>}
          </div>

          {actionError && (
            <p className="form-error" role="alert">
              {actionError}
            </p>
          )}
          {statusMessage && (
            <p className="settings-saved" role="status">
              {statusMessage}
            </p>
          )}

          {selected ? (
            <>
              <h3 className="sing-title">{selected.title}</h3>
              <div className="imagine-badges">
                <span className="imagine-badge">{selected.preset_title}</span>
                <span className="imagine-badge">{selected.duration}s</span>
                <span className="imagine-badge">
                  {selected.generator === 'worker-model' ? 'Local audio model' : 'Local synth'}
                </span>
              </div>
              <audio
                className="look-audio"
                controls
                src={selected.audio_url}
                aria-label={`AI-generated sound: ${selected.title}`}
              />
              <div className="sing-lyrics">
                <span className="field-label">Sound prompt</span>
                <p>{selected.prompt}</p>
              </div>
              <p className="creator-note">{selected.note}</p>
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => void handleDownload()}
                >
                  Download WAV
                </button>
                <button
                  type="button"
                  className="ui-button"
                  onClick={() => void handleDelete(selected.id)}
                >
                  Delete
                </button>
              </div>
            </>
          ) : (
            <div className="imagine-empty">
              <Icon name="wave" size={30} />
              <p>No sound yet. Pick a preset or describe a sound and press Create sound.</p>
            </div>
          )}
        </section>
      </div>

      {clips.length > 0 && (
        <section className="creator-card sing-gallery-card" aria-label="Sound gallery">
          <div className="creator-result-head">
            <div>
              <p className="eyebrow">Gallery</p>
              <h2>Synthesized on this machine</h2>
            </div>
            <span className="field-hint">{clips.length} saved</span>
          </div>
          <div className="sing-gallery">
            {clips.map((clip) => (
              <button
                key={clip.id}
                type="button"
                className={`sing-thumb ${clip.id === selectedId ? 'is-active' : ''}`.trim()}
                onClick={() => setSelectedId(clip.id)}
                aria-label={`Open sound: ${clip.title}`}
                aria-pressed={clip.id === selectedId}
              >
                <span className="sing-thumb-icon" aria-hidden="true">
                  <Icon name="wave" size={20} />
                </span>
                <span className="sing-thumb-copy">
                  <strong>{clip.title}</strong>
                  <small>
                    {clip.preset_title} · {clip.duration}s
                  </small>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
