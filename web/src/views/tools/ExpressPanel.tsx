import { useState } from 'react';
import { createExpressClip } from '../../api/express';

const NOTICE =
  'Expression and micro-expression animation needs local expression/EMO-style worker; no fake output is produced.';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function ExpressPanel({ compact = false }: { compact?: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      await createExpressClip({ media: file });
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
        <span className="imagine-badge">Needs local expression/EMO-style worker</span> {NOTICE}
      </p>
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Video or image to animate</span>
          <input
            aria-label="Video or image to animate"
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
            {busy ? 'Checking local worker...' : 'Animate expression'}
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
