import { useRef, useState } from 'react';
import { api } from '../../api';
import type { VerifyMediaResult } from '../../api/trust';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function VerifyMediaPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<VerifyMediaResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function chooseFile(next: File | null) {
    setError(null);
    setResult(null);
    setFile(next);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await api.verifyMedia(file));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="creator-card verify-media-panel" aria-label="Verify media">
      <p className="eyebrow">Verify</p>
      <h2>Check a media file locally</h2>
      <p className="field-hint">
        Inspect an image, audio or video file on this machine: SHA-256 hash, format, embedded
        metadata and any AI-generation markers. These are local checks, not a definitive
        authenticity verdict.
      </p>
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Media file</span>
          <input
            ref={inputRef}
            type="file"
            accept="image/*,audio/*,video/*,.png,.jpg,.jpeg,.webp,.wav,.mp3,.ogg,.mp4"
            onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
          />
          {file && <span className="field-hint">{file.name}</span>}
        </label>
        <div className="creator-actions">
          <button type="submit" className="primary-button" disabled={busy || !file}>
            {busy ? 'Checking…' : 'Check media locally'}
          </button>
        </div>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {result && (
        <div className="scan-result" aria-label="Media verification result">
          <div className="creator-result-head">
            <div>
              <strong>{result.filename}</strong>
              <p className="field-hint">
                {result.size_bytes.toLocaleString()} bytes · SHA-256 <code>{result.sha256}</code>
              </p>
            </div>
            <span className="imagine-badge">{result.label}</span>
          </div>
          <ul className="verify-checks">
            {result.checks.map((check) => (
              <li key={check.id} className={`verify-check is-${check.status}`}>
                <span className="verify-check-status">{check.status}</span>
                <div>
                  <strong>{check.label}</strong>
                  <p>{check.detail}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="creator-note">{result.note}</p>
        </div>
      )}
    </section>
  );
}
