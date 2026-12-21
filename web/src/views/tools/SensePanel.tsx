import { useState } from 'react';
import { analyzeSense, type SenseResult } from '../../api/sense';

const FALLBACK_NOTE =
  'No audio/face model; needs local emotion/prosody worker for real signals';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function SensePanel({ compact = false }: { compact?: boolean }) {
  const [text, setText] = useState('');
  const [duration, setDuration] = useState('');
  const [result, setResult] = useState<SenseResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const seconds = duration.trim() ? Number(duration) : null;
      const payload: { text: string; duration_s?: number | null } = { text };
      if (seconds !== null && Number.isFinite(seconds)) payload.duration_s = seconds;
      setResult(await analyzeSense(payload));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className={`creator-card sense-panel${compact ? ' is-compact' : ''}`}
      aria-label="Sense"
    >
      <p className="eyebrow">Wave 3 - Sense</p>
      <h2>Check transcript heuristics</h2>
      <p className="field-hint">
        Basic transcript heuristics only: word count, optional pace estimate, filler-word ratio,
        simple tone word lists and an engagement score. {FALLBACK_NOTE}.
      </p>
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Transcript to analyze</span>
          <textarea
            aria-label="Transcript to analyze"
            rows={4}
            value={text}
            maxLength={20000}
            placeholder="Paste what was said..."
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <label className="field">
          <span className="field-label">Duration (seconds, optional)</span>
          <input
            aria-label="Duration (seconds)"
            type="number"
            min={0}
            step="0.1"
            value={duration}
            placeholder="e.g. 30"
            onChange={(event) => setDuration(event.target.value)}
          />
        </label>
        <div className="creator-actions">
          <button type="submit" className="primary-button" disabled={busy || !text.trim()}>
            {busy ? 'Analyzing locally...' : 'Analyze transcript'}
          </button>
        </div>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {result && (
        <div className="scan-result" aria-label="Sense result">
          <div className="creator-result-head">
            <div>
              <strong>Transcript signals</strong>
              <p className="field-hint">
                {result.word_count} words - filler ratio {(result.filler_ratio * 100).toFixed(1)}% -{' '}
                {result.tone_label ?? result.tone} tone
              </p>
            </div>
            <span className="imagine-badge">{result.label}</span>
          </div>
          <ul className="sense-metrics">
            <li>Words: {result.word_count}</li>
            <li>Filler words: {result.filler_count} ({result.filler_ratio.toFixed(2)} ratio)</li>
            <li>
              Tone: {result.tone_label ?? result.tone}
              {result.tone_detail
                ? ` (positive ${result.tone_detail.positive}, negative ${result.tone_detail.negative})`
                : ''}
            </li>
            <li>Engagement score: {result.engagement_score}/100{result.engagement_band ? ` (${result.engagement_band})` : ''}</li>
            {typeof result.words_per_minute === 'number' && (
              <li>
                Pace: {result.words_per_minute} words/min ({result.pace_label ?? 'estimated'})
              </li>
            )}
          </ul>
          <p className="creator-note">{result.note}</p>
        </div>
      )}
    </section>
  );
}
