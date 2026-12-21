import { useState } from 'react';
import { createEraseImage, createEraseVideo } from '../../api/erase';

const NOTICE =
  'Object removal needs local inpaint/removal worker (LaMa/ProPainter); no fake erased image or video is produced.';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function isVideoFile(file: File): boolean {
  if (file.type.startsWith('video/')) return true;
  return /\.(mp4|webm|mov)$/i.test(file.name);
}

export function ErasePanel({ compact = false }: { compact?: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (isVideoFile(file)) {
        await createEraseVideo({ video: file, prompt: prompt.trim() });
      } else {
        await createEraseImage({ image: file, prompt: prompt.trim() });
      }
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className={`creator-card erase-panel${compact ? ' is-compact' : ''}`}
      aria-label="Erase"
    >
      <p className="eyebrow">Wave 3 - Erase</p>
      <h2>Remove an object from an image or video</h2>
      <p className="field-hint" role="status">
        <span className="imagine-badge">Needs local inpaint/removal worker</span> {NOTICE}
      </p>
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Media to erase</span>
          <input
            aria-label="Media to erase"
            type="file"
            accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime"
            disabled={busy}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setError(null);
            }}
          />
          {file && (
            <span className="field-hint">
              {file.name} - {isVideoFile(file) ? 'video' : 'image'}
            </span>
          )}
        </label>
        <label className="field">
          <span className="field-label">What to remove (optional)</span>
          <input
            aria-label="What to remove"
            value={prompt}
            maxLength={400}
            placeholder="e.g. the sign in the background"
            onChange={(event) => setPrompt(event.target.value)}
          />
        </label>
        <div className="creator-actions">
          <button type="submit" className="primary-button" disabled={busy || !file}>
            {busy ? 'Checking local worker...' : 'Erase object'}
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
