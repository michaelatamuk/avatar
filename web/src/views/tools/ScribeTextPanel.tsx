import { useState } from 'react';
import { analyzeScribeText, type ScribeResult } from '../../api/scribe';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function ScribeTextPanel() {
  const [text, setText] = useState('');
  const [result, setResult] = useState<ScribeResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await analyzeScribeText(text.trim()));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="creator-card scribe-panel" aria-label="Scribe text">
      <p className="eyebrow">Scribe</p>
      <h2>Label speakers and chapters</h2>
      <p className="field-hint">
        Paste a transcript or notes to add rule-based speaker labels and chapter breaks locally.
        For acoustic speaker separation, connect a local diarization model.
      </p>
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Transcript or text</span>
          <textarea
            rows={6}
            value={text}
            maxLength={50000}
            placeholder={'Mara: We agreed to launch on Friday.\nTom: I will send the invite list.'}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <div className="creator-actions">
          <button type="submit" className="primary-button" disabled={busy || !text.trim()}>
            {busy ? 'Scribing…' : 'Scribe text'}
          </button>
        </div>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {result && (
        <div className="scan-result" aria-label="Scribe result">
          <div className="creator-result-head">
            <div>
              <strong>Speakers &amp; chapters</strong>
              <p className="field-hint">
                {result.speaker_count} speaker(s) · {result.turns.length} turn(s) ·{' '}
                {result.chapters.length} chapter(s)
              </p>
            </div>
            <span className="imagine-badge">{result.label}</span>
          </div>
          <div className="creator-actions">
            {result.speakers.map((speaker) => (
              <span key={speaker} className="imagine-badge">
                {speaker}
              </span>
            ))}
          </div>
          <ul className="tt-log">
            {result.chapters.map((chapter) => (
              <li key={chapter.order}>
                <strong>
                  {chapter.order}. {chapter.title}
                </strong>{' '}
                — {chapter.summary}
              </li>
            ))}
          </ul>
          <p className="creator-note">{result.note}</p>
        </div>
      )}
    </section>
  );
}
