import { useEffect, useState } from 'react';
import { createGazeClip, gazeInfo, type GazeInfo, type GazeResult } from '../../api/gaze';

const NOTICE =
  'Eye-contact/gaze redirection needs local gaze/DeepVOG-style worker; no fake gaze-corrected clip is produced.';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function GazePanel({ compact = false }: { compact?: boolean }) {
  const [info, setInfo] = useState<GazeInfo | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [direction, setDirection] = useState('camera');
  const [result, setResult] = useState<GazeResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    gazeInfo()
      .then((data) => {
        if (!cancelled) setInfo(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const unavailable = Boolean(info && !info.available);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!file || unavailable || busy) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await createGazeClip({ media: file, direction }));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className={`creator-card gaze-panel${compact ? ' is-compact' : ''}`}
      aria-label="Gaze"
    >
      <p className="eyebrow">Wave 3 - Gaze</p>
      <h2>Add eye contact to a presenter clip</h2>
      <p className="field-hint" role="status">
        <span className="imagine-badge">{info?.available ? info.label : 'Needs local gaze/DeepVOG-style worker'}</span>{' '}
        {info?.note ?? NOTICE}
      </p>
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Presenter clip or image</span>
          <input
            aria-label="Presenter clip or image"
            type="file"
            accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime"
            disabled={busy || unavailable}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setError(null);
              setResult(null);
            }}
          />
          {file && <span className="field-hint">{file.name}</span>}
        </label>
        <label className="field">
          <span className="field-label">Gaze direction</span>
          <select
            aria-label="Gaze direction"
            value={direction}
            disabled={busy || unavailable}
            onChange={(event) => setDirection(event.target.value)}
          >
            <option value="camera">Camera / eye contact</option>
            <option value="center">Center</option>
            <option value="left">Left</option>
            <option value="right">Right</option>
            <option value="up">Up</option>
            <option value="down">Down</option>
          </select>
        </label>
        <div className="creator-actions">
          <button type="submit" className="primary-button" disabled={busy || unavailable || !file}>
            {busy ? 'Adjusting gaze locally...' : 'Redirect gaze'}
          </button>
        </div>
      </form>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {result && (result.image_url || result.video_url) && (
        <div className="clean-result" aria-label="Gaze result">
          <div className="creator-result-head">
            <div>
              <strong>{result.label ?? 'Local gaze adjustment'}</strong>
              <p className="field-hint">
                {result.kind === 'video' ? 'MP4 video' : 'PNG image'} - {result.direction ?? direction}
              </p>
            </div>
            <span className="imagine-badge">{result.label}</span>
          </div>
          {result.kind === 'video' ? (
            <video controls src={result.video_url} aria-label="Gaze-adjusted clip" />
          ) : (
            <img src={result.image_url} alt="Gaze-adjusted image" />
          )}
          {result.download_url && (
            <div className="creator-actions">
              <a className="ui-button ui-button-secondary" href={result.download_url} download>
                Download result
              </a>
            </div>
          )}
          <p className="creator-note">{result.note}</p>
        </div>
      )}
    </section>
  );
}
