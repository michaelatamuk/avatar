import { useState } from 'react';
import { renderVector, type VectorRenderResult } from '../../api/vector';
import { triggerBlobDownload } from '../studios/utils';

const STYLE_OPTIONS = [
  { id: 'badge', title: 'Round badge' },
  { id: 'icon', title: 'Flat icon' },
  { id: 'spot', title: 'Spot illustration' },
];

const PALETTE_OPTIONS = [
  { id: 'calm', title: 'Calm' },
  { id: 'sunset', title: 'Sunset' },
  { id: 'forest', title: 'Forest' },
  { id: 'ocean', title: 'Ocean' },
  { id: 'mono', title: 'Mono' },
];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function VectorPanel({ compact = false }: { compact?: boolean }) {
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState('badge');
  const [palette, setPalette] = useState('calm');
  const [result, setResult] = useState<VectorRenderResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!prompt.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      setResult(
        await renderVector({
          prompt: prompt.trim(),
          style,
          palette,
        }),
      );
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  function handleDownload() {
    if (!result) return;
    const blob = new Blob([result.svg], { type: 'image/svg+xml' });
    triggerBlobDownload(blob, `vector-${result.icon}-${result.style}.svg`);
  }

  return (
    <section
      className={`creator-card vector-panel${compact ? ' is-compact' : ''}`}
      aria-label="Vector"
    >
      <p className="eyebrow">Wave 3 - Vector</p>
      <h2>Make a vector badge or icon</h2>
      <p className="field-hint">
        Describe an icon (leaf, lantern, castle, rocket, star, shield, book, music note, wave,
        mountain, cat, robot and more). Rendered locally as an editable template SVG.
      </p>
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Vector prompt</span>
          <input
            aria-label="Vector prompt"
            value={prompt}
            maxLength={500}
            placeholder="e.g. a cozy lantern badge for the cover"
            onChange={(event) => setPrompt(event.target.value)}
          />
        </label>
        <div className="creator-form-row">
          <label className="field">
            <span className="field-label">Vector style</span>
            <select
              aria-label="Vector style"
              value={style}
              onChange={(event) => setStyle(event.target.value)}
            >
              {STYLE_OPTIONS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Colour palette</span>
            <select
              aria-label="Colour palette"
              value={palette}
              onChange={(event) => setPalette(event.target.value)}
            >
              {PALETTE_OPTIONS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="creator-actions">
          <button type="submit" className="primary-button" disabled={busy || !prompt.trim()}>
            {busy ? 'Drawing locally...' : 'Make vector SVG'}
          </button>
        </div>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {result && (
        <div className="scan-result" aria-label="Vector result">
          <div className="creator-result-head">
            <div>
              <strong>{result.title}</strong>
              <p className="field-hint">
                Icon: {result.icon} - {result.style} - {result.palette_title} - {result.size}px
              </p>
            </div>
            <span className="imagine-badge">{result.label}</span>
          </div>
          <div
            className="vector-preview"
            aria-label="Vector preview"
            dangerouslySetInnerHTML={{ __html: result.svg }}
          />
          <p className="creator-note">{result.note}</p>
          <div className="creator-actions">
            <button type="button" className="secondary-button" onClick={handleDownload}>
              Download SVG
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
