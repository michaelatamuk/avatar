import { useEffect, useState } from 'react';
import { createExpressClip, expressInfo, type ExpressInfo, type ExpressResult } from '../../api/express';

const NOTICE =
  'Expression and micro-expression animation needs local expression/EMO-style worker; no fake output is produced.';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function ExpressPanel({ compact = false }: { compact?: boolean }) {
  const [info, setInfo] = useState<ExpressInfo | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [audio, setAudio] = useState<File | null>(null);
  const [prompt, setPrompt] = useState('');
  const [result, setResult] = useState<ExpressResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    expressInfo()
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
      setResult(
        await createExpressClip({
          media: file,
          prompt: prompt.trim() || undefined,
          audio,
        }),
      );
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className={`creator-card express-panel${compact ? ' is-compact' : ''}`}
      aria-label="Express"
    >
      <p className="eyebrow">Wave 3 - Express</p>
      <h2>Add full-face expression to a clip</h2>
      <p className="field-hint" role="status">
        <span className="imagine-badge">
          {info?.available ? info.label : 'Needs local expression/EMO-style worker'}
        </span>{' '}
        {info?.note ?? NOTICE}
      </p>
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Video or image to animate</span>
          <input
            aria-label="Video or image to animate"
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
          <span className="field-label">Expression direction (optional)</span>
          <input
            aria-label="Expression prompt"
            value={prompt}
            maxLength={300}
            placeholder="e.g. warm smile, surprised, dramatic"
            disabled={busy || unavailable}
            onChange={(event) => setPrompt(event.target.value)}
          />
        </label>
        <label className="field">
          <span className="field-label">Audio for mouth sync (optional)</span>
          <input
            aria-label="Audio for mouth sync"
            type="file"
            accept="audio/wav,audio/mpeg,audio/mp4,audio/ogg,audio/webm"
            disabled={busy || unavailable}
            onChange={(event) => {
              setAudio(event.target.files?.[0] ?? null);
              setError(null);
            }}
          />
          {audio && <span className="field-hint">{audio.name}</span>}
        </label>
        <div className="creator-actions">
          <button type="submit" className="primary-button" disabled={busy || unavailable || !file}>
            {busy ? 'Animating locally...' : 'Animate expression'}
          </button>
        </div>
      </form>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {result?.video_url && (
        <div className="clean-result" aria-label="Express result">
          <div className="creator-result-head">
            <div>
              <strong>{result.label ?? 'Local expression animation'}</strong>
              <p className="field-hint">{result.source_kind === 'video' ? 'MP4 video' : 'Image animated to MP4'}</p>
            </div>
            <span className="imagine-badge">{result.label}</span>
          </div>
          <video controls src={result.video_url} aria-label="Animated expression clip" />
          {result.download_url && (
            <div className="creator-actions">
              <a className="ui-button ui-button-secondary" href={result.download_url} download>
                Download MP4
              </a>
            </div>
          )}
          <p className="creator-note">{result.note}</p>
        </div>
      )}
    </section>
  );
}
