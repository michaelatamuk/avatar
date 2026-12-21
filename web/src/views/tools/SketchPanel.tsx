import { useEffect, useState } from 'react';
import {
  previewSketch,
  renderSketch,
  sketchInfo,
  type SketchPreview,
  type SketchRenderResult,
} from '../../api/sketch';

const FALLBACK_NOTE =
  'Sketch preview only; generated image needs local sketch/ControlNet worker';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function SketchPanel({ compact = false }: { compact?: boolean }) {
  const [infoNote, setInfoNote] = useState(FALLBACK_NOTE);
  const [renderNote, setRenderNote] = useState(
    'Sketch-conditioned image generation needs local sketch/ControlNet worker; no fake generated image was produced.',
  );
  const [available, setAvailable] = useState<boolean | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [prompt, setPrompt] = useState('');
  const [preview, setPreview] = useState<SketchPreview | null>(null);
  const [renderResult, setRenderResult] = useState<SketchRenderResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    sketchInfo()
      .then((data) => {
        if (cancelled) return;
        if (data.note) setInfoNote(data.note);
        if (data.render_note) setRenderNote(data.render_note);
        setAvailable(Boolean(data.available));
      })
      .catch(() => {
        // Keep the honest fallback note; preview still works with the local backend.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const unavailable = available === false;

  async function handlePreview(event: React.FormEvent) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      setPreview(await previewSketch(file));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerate() {
    if (!file || !prompt.trim() || generating || unavailable) return;
    setGenerating(true);
    setError(null);
    setRenderResult(null);
    try {
      const rendered = await renderSketch({ sketch: file, prompt: prompt.trim() });
      if (rendered.image_url) {
        setRenderResult(rendered);
      } else {
        setError(renderNote);
      }
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setGenerating(false);
    }
  }

  return (
    <section
      className={`creator-card sketch-panel${compact ? ' is-compact' : ''}`}
      aria-label="Sketch"
    >
      <p className="eyebrow">Wave 3 - Sketch</p>
      <h2>Turn a sketch into a clean lineart preview</h2>
      <p className="field-hint">{infoNote}</p>
      {unavailable && (
        <p className="creator-note" role="status">
          <span className="imagine-badge">Needs local sketch/ControlNet worker</span> Preview works
          locally; generating an image from the sketch is disabled and no fake picture is produced.
        </p>
      )}
      <form className="creator-form" onSubmit={(event) => void handlePreview(event)}>
        <label className="field">
          <span className="field-label">Sketch image</span>
          <input
            aria-label="Sketch image"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={busy}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setPreview(null);
              setRenderResult(null);
              setError(null);
            }}
          />
          {file && <span className="field-hint">{file.name}</span>}
        </label>
        <div className="creator-actions">
          <button type="submit" className="primary-button" disabled={busy || !file}>
            {busy ? 'Cleaning locally...' : 'Clean sketch preview'}
          </button>
        </div>
      </form>

      {preview && (
        <div className="scan-result" aria-label="Sketch preview result">
          <div className="creator-result-head">
            <div>
              <strong>{preview.filename}</strong>
              <p className="field-hint">
                {preview.width} x {preview.height} px - {(preview.bytes / 1024).toFixed(1)} KB - PNG
              </p>
            </div>
            <span className="imagine-badge">{preview.label}</span>
          </div>
          <img className="sketch-preview" src={preview.preview_url} alt="Sketch lineart preview" />
          <p className="creator-note">{preview.note}</p>
          <div className="creator-actions">
            <a className="secondary-button" href={preview.download_url} download={`${preview.id}.png`}>
              Download lineart PNG
            </a>
          </div>
        </div>
      )}

      <div className="creator-form">
        <label className="field">
          <span className="field-label">Sketch prompt</span>
          <input
            aria-label="Sketch prompt"
            value={prompt}
            maxLength={1000}
            placeholder="e.g. a lantern-lit cabin in the snow"
            onChange={(event) => setPrompt(event.target.value)}
          />
        </label>
        <div className="creator-actions">
          <button
            type="button"
            className="primary-button"
            disabled={generating || unavailable || !file || !prompt.trim()}
            onClick={() => void handleGenerate()}
          >
            {generating ? 'Generating locally...' : 'Generate from sketch'}
          </button>
        </div>
        <p className="creator-note">{renderNote}</p>
      </div>

      {renderResult?.image_url && (
        <div className="scan-result" aria-label="Sketch render result">
          <div className="creator-result-head">
            <div>
              <strong>{renderResult.prompt ?? 'Sketch render'}</strong>
              <p className="field-hint">
                {renderResult.width && renderResult.height
                  ? `${renderResult.width} x ${renderResult.height} px - PNG`
                  : 'PNG image'}
              </p>
            </div>
            <span className="imagine-badge">{renderResult.label}</span>
          </div>
          <img className="sketch-preview" src={renderResult.image_url} alt="Sketch render" />
          <p className="creator-note">{renderResult.note}</p>
          {renderResult.download_url && (
            <div className="creator-actions">
              <a
                className="secondary-button"
                href={renderResult.download_url}
                download={`${renderResult.id ?? 'sketch-render'}.png`}
              >
                Download render PNG
              </a>
            </div>
          )}
        </div>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
