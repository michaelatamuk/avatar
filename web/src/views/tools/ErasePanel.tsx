import { useState } from 'react';
import { createEraseImage, createEraseVideo, type EraseResult } from '../../api/erase';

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
  const [mask, setMask] = useState<File | null>(null);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EraseResult | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      if (isVideoFile(file)) {
        const erased = await createEraseVideo({
          video: file,
          mask,
          prompt: prompt.trim(),
        });
        setResult(erased);
      } else {
        const erased = await createEraseImage({
          image: file,
          mask,
          prompt: prompt.trim(),
        });
        setResult(erased);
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
              setResult(null);
            }}
          />
          {file && (
            <span className="field-hint">
              {file.name} - {isVideoFile(file) ? 'video' : 'image'}
            </span>
          )}
        </label>
        {file && (
          <label className="field">
            <span className="field-label">Mask image (white marks the area to remove)</span>
            <input
              aria-label="Mask image"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy}
              onChange={(event) => {
                setMask(event.target.files?.[0] ?? null);
                setError(null);
                setResult(null);
              }}
            />
            <span className="field-hint">
              {isVideoFile(file)
                ? 'Required for local LaMa video inpainting: the static white mask is applied to every frame.'
                : 'Required for local LaMa image inpainting: paint the object white and the rest black.'}
            </span>
            {mask && <span className="field-hint">{mask.name}</span>}
          </label>
        )}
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
            {busy ? 'Erasing locally...' : 'Erase object'}
          </button>
        </div>
      </form>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {result && (result.image_url || result.video_url) && (
        <div className="scan-result" aria-label="Erase result">
          <div className="creator-result-head">
            <div>
              <strong>{result.filename ?? result.id}</strong>
              <p className="field-hint">
                {result.video_url
                  ? 'MP4 video'
                  : result.width && result.height
                    ? `${result.width} x ${result.height} px - PNG`
                    : 'PNG image'}
              </p>
            </div>
            <span className="imagine-badge">{result.label}</span>
          </div>
          {result.video_url ? (
            <video controls src={result.video_url} aria-label="Erased video" />
          ) : (
            <img className="erase-preview" src={result.image_url} alt="Erased image" />
          )}
          <p className="creator-note">{result.note}</p>
          {result.download_url && (
            <div className="creator-actions">
              <a
                className="secondary-button"
                href={result.download_url}
                download={`${result.id ?? 'erase'}.${result.video_url ? 'mp4' : 'png'}`}
              >
                {result.video_url ? 'Download MP4' : 'Download PNG'}
              </a>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
