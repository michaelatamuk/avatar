import { useEffect, useState } from 'react';
import {
  createAiRestyleClip,
  createRestyleClip,
  restyleInfo,
  type RestyleClip,
  type RestyleInfo,
} from '../../api/restyle';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function RestyleClipPanel() {
  const [info, setInfo] = useState<RestyleInfo | null>(null);
  const [video, setVideo] = useState<File | null>(null);
  const [preset, setPreset] = useState('warm');
  const [clip, setClip] = useState<RestyleClip | null>(null);
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiStrength, setAiStrength] = useState('0.35');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    restyleInfo()
      .then((data) => {
        if (cancelled) return;
        setInfo(data);
        if (data.presets.length > 0) setPreset(data.presets[0].id);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const unavailable = Boolean(info && !info.ffmpeg_available);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!video || unavailable || busy) return;
    setBusy(true);
    setError(null);
    try {
      setClip(await createRestyleClip({ video, preset }));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleAiSubmit() {
    if (!video || !aiPrompt.trim() || !info?.ai_available || aiBusy) return;
    setAiBusy(true);
    setError(null);
    try {
      const strength = Number(aiStrength);
      setClip(
        await createAiRestyleClip({
          video,
          prompt: aiPrompt.trim(),
          strength: Number.isFinite(strength) && strength > 0 ? strength : 0.35,
        }),
      );
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAiBusy(false);
    }
  }

  return (
    <section className="creator-card restyle-clip-panel" aria-label="Restyle clips">
      <p className="eyebrow">Restyle</p>
      <h2>Restyle clips with a local colour filter</h2>
      <p className="field-hint">
        {info?.note ??
          'Simple local ffmpeg colour filter presets - not an AI video restyle; no cloud service is called.'}
      </p>
      {unavailable && (
        <p className="form-error" role="alert">
          Local ffmpeg was not found, so Restyle clips are disabled.
        </p>
      )}
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Video clip</span>
          <input
            type="file"
            accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
            onChange={(event) => {
              setVideo(event.target.files?.[0] ?? null);
              setError(null);
              setClip(null);
            }}
          />
          {video && <span className="field-hint">{video.name}</span>}
        </label>
        <label className="field">
          <span className="field-label">Colour preset</span>
          <select value={preset} onChange={(event) => setPreset(event.target.value)}>
            {(info?.presets.length
              ? info.presets
              : [
                  { id: 'warm', title: 'Warm', description: '' },
                  { id: 'cool', title: 'Cool', description: '' },
                  { id: 'noir', title: 'Noir', description: '' },
                ]
            ).map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </label>
        <div className="creator-actions">
          <button
            type="submit"
            className="primary-button"
            disabled={busy || !video || unavailable}
          >
            {busy ? 'Applying filter...' : 'Apply colour filter'}
          </button>
        </div>
      </form>

      <div className="creator-form">
        <p className="eyebrow">AI restyle (local worker)</p>
        <p className="field-hint">
          {info?.ai_note ??
            'AI video restyle needs local restyle worker (diffusers + ffmpeg); no fake AI restyle is produced.'}
        </p>
        {info && !info.ai_available && (
          <p className="creator-note" role="status">
            <span className="imagine-badge">Needs local AI restyle worker</span> Frame-wise AI
            restyle is disabled and no fake AI video is produced.
          </p>
        )}
        <label className="field">
          <span className="field-label">Style prompt</span>
          <input
            aria-label="AI restyle prompt"
            value={aiPrompt}
            maxLength={600}
            placeholder="e.g. soft watercolor painting"
            onChange={(event) => setAiPrompt(event.target.value)}
          />
        </label>
        <label className="field">
          <span className="field-label">Restyle strength</span>
          <input
            aria-label="AI restyle strength"
            type="number"
            min={0.05}
            max={0.95}
            step={0.05}
            value={aiStrength}
            onChange={(event) => setAiStrength(event.target.value)}
          />
        </label>
        <div className="creator-actions">
          <button
            type="button"
            className="ui-button ui-button-secondary"
            disabled={aiBusy || busy || !video || !aiPrompt.trim() || !info?.ai_available}
            onClick={() => void handleAiSubmit()}
          >
            {aiBusy ? 'Restyling with AI...' : 'Restyle with AI'}
          </button>
        </div>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {clip && (
        <div className="clean-result" aria-label="Restyle clip result">
          <div className="creator-result-head">
            <div>
              <strong>{clip.preset_title}</strong>
              <p className="field-hint">
                {clip.filename} · {clip.bytes} bytes
              </p>
            </div>
            <span className="imagine-badge">{clip.label}</span>
          </div>
          <video controls src={clip.video_url} aria-label="Restyled clip" />
          <div className="creator-actions">
            <a className="ui-button ui-button-secondary" href={clip.download_url} download>
              Download MP4
            </a>
          </div>
          <p className="creator-note">{clip.note}</p>
        </div>
      )}
    </section>
  );
}
