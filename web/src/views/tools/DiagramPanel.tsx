import { useEffect, useState } from 'react';
import {
  diagramPresets,
  exportDiagram,
  renderDiagram,
  type DiagramExportFormat,
  type DiagramPalette,
  type DiagramResult,
} from '../../api/diagram';
import { triggerBlobDownload } from '../studios/utils';

const FALLBACK_PALETTES: DiagramPalette[] = [
  { id: 'calm', title: 'Calm' },
  { id: 'dark', title: 'Dark' },
  { id: 'forest', title: 'Forest' },
];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function slugify(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'diagram';
}

export function DiagramPanel() {
  const [title, setTitle] = useState('');
  const [outline, setOutline] = useState('');
  const [style, setStyle] = useState('calm');
  const [palettes, setPalettes] = useState<DiagramPalette[]>(FALLBACK_PALETTES);
  const [result, setResult] = useState<DiagramResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState<DiagramExportFormat | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    diagramPresets()
      .then((data) => {
        if (cancelled) return;
        const items = data.presets?.length ? data.presets : data.styles;
        if (items?.length) {
          setPalettes(items);
          setStyle((current) =>
            items.some((item) => item.id === current) ? current : (items[0]?.id ?? current),
          );
        }
      })
      .catch(() => {
        // Keep the static fallback palettes; rendering still works with the local backend.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!outline.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      setResult(
        await renderDiagram({
          title: title.trim(),
          outline,
          style,
        }),
      );
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleDownload(format: DiagramExportFormat) {
    if (!result || exporting) return;
    setExporting(format);
    setError(null);
    try {
      const blob = await exportDiagram(
        { title: title.trim() || result.title, outline, style: result.style },
        format,
      );
      triggerBlobDownload(blob, `${slugify(result.title)}.${format}`);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setExporting(null);
    }
  }

  return (
    <section className="creator-card diagram-panel" aria-label="Diagram">
      <p className="eyebrow">Wave 3 - Diagram</p>
      <h2>Turn an outline into a diagram</h2>
      <p className="field-hint">
        Lines with arrows (<code>A -&gt; B</code>) become a flowchart; headings, bullets and
        indentation become a mind map. Rendered locally as clean SVG with no LLM or cloud call.
      </p>
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Diagram title</span>
          <input
            aria-label="Diagram title"
            value={title}
            maxLength={120}
            placeholder="e.g. Launch plan"
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className="field">
          <span className="field-label">Outline</span>
          <textarea
            aria-label="Outline"
            rows={6}
            value={outline}
            maxLength={8000}
            placeholder={'# Research\n- Interview notes\n- Market scan\n# Build\n- Diagram renderer'}
            onChange={(event) => setOutline(event.target.value)}
          />
          <span className="field-hint">
            Or use arrows: Idea -&gt; Research -&gt; Build. Up to 60 nodes.
          </span>
        </label>
        <label className="field">
          <span className="field-label">Diagram style</span>
          <select
            aria-label="Diagram style"
            value={style}
            onChange={(event) => setStyle(event.target.value)}
          >
            {palettes.map((palette) => (
              <option key={palette.id} value={palette.id}>
                {palette.title}
              </option>
            ))}
          </select>
        </label>
        <div className="creator-actions">
          <button type="submit" className="primary-button" disabled={busy || !outline.trim()}>
            {busy ? 'Rendering locally...' : 'Render diagram'}
          </button>
        </div>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {result && (
        <div className="scan-result" aria-label="Diagram result">
          <div className="creator-result-head">
            <div>
              <strong>{result.title}</strong>
              <p className="field-hint">
                {result.kind === 'flowchart' ? 'Flowchart' : 'Mind map'} - {result.node_count}{' '}
                node(s) - {result.edge_count} connection(s) - {result.style_title}
              </p>
            </div>
            <span className="imagine-badge">{result.label}</span>
          </div>
          <div
            className="diagram-preview"
            aria-label="Diagram preview"
            dangerouslySetInnerHTML={{ __html: result.svg }}
          />
          <p className="creator-note">{result.note}</p>
          <div className="creator-actions">
            <button
              type="button"
              className="secondary-button"
              disabled={exporting !== null}
              onClick={() => void handleDownload('svg')}
            >
              {exporting === 'svg' ? 'Preparing SVG...' : 'Download SVG'}
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={exporting !== null}
              onClick={() => void handleDownload('html')}
            >
              {exporting === 'html' ? 'Preparing HTML...' : 'Download HTML'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
