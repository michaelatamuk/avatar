import { useEffect, useState } from 'react';
import {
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
