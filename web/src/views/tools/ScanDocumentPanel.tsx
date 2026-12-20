import { useRef, useState } from 'react';
import { scanDocument, type ScanDocumentResult } from '../../api/scan';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function ScanDocumentPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ScanDocumentResult | null>(null);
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
      setResult(await scanDocument(file));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="creator-card scan-panel" aria-label="Scan a document">
      <p className="eyebrow">Scan</p>
      <h2>Scan a document</h2>
      <p className="field-hint">
        Extract text from TXT, Markdown, CSV or DOCX files locally. Images and PDF need a local OCR
        worker and will say so instead of guessing.
      </p>
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Document file</span>
          <input
            ref={inputRef}
            type="file"
            accept=".txt,.md,.csv,.docx,.pdf,image/*,text/plain,text/markdown,text/csv"
            onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
          />
          {file && <span className="field-hint">{file.name}</span>}
        </label>
        <div className="creator-actions">
          <button type="submit" className="primary-button" disabled={busy || !file}>
            {busy ? 'Scanning…' : 'Scan document'}
          </button>
        </div>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {result && (
        <div className="scan-result">
          <div className="creator-result-head">
            <div>
              <strong>{result.filename}</strong>
              <p className="field-hint">
                {result.source} · {result.chars} chars · {result.words} words ·{' '}
                {result.tables.length} {result.tables.length === 1 ? 'table row' : 'table rows'}
              </p>
            </div>
            <span className="imagine-badge">{result.label}</span>
          </div>
          <p className="creator-note">{result.note}</p>
          <pre className="scan-text" aria-label="Extracted text preview">
            {result.text}
          </pre>
        </div>
      )}
    </section>
  );
}
