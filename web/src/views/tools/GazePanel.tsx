import { useState } from 'react';
import { createGazeClip } from '../../api/gaze';

const NOTICE =
  'Eye-contact/gaze redirection needs local gaze/DeepVOG-style worker; no fake gaze-corrected clip is produced.';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function GazePanel({ compact = false }: { compact?: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      await createGazeClip({ media: file });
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
        <span className="imagine-badge">Needs local gaze/DeepVOG-style worker</span> {NOTICE}
      </p>
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Presenter clip or image</span>
          <input
            aria-label="Presenter clip or image"
            type="file"
            accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime"
            disabled={busy}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setError(null);
            }}
          />
          {file && <span className="field-hint">{file.name}</span>}
        </label>
        <div className="creator-actions">
          <button type="submit" className="primary-button" disabled={busy || !file}>
            {busy ? 'Checking local worker...' : 'Redirect gaze'}
          </button>
        </div>
      </form>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
