import { useState } from 'react';
import { analyzeScribeText, diarizeScribeAudio, type ScribeResult } from '../../api/scribe';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function ScribeTextPanel() {
  const [text, setText] = useState('');
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [result, setResult] = useState<ScribeResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [audioBusy, setAudioBusy] = useState(false);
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

  async function handleAudioSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!audioFile || audioBusy) return;
    setAudioBusy(true);
    setError(null);
    try {
      setResult(await diarizeScribeAudio(audioFile));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAudioBusy(false);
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

      <form className="creator-form" onSubmit={(event) => void handleAudioSubmit(event)}>
        <p className="eyebrow">Scribe audio (acoustic diarization)</p>
        <p className="field-hint">
          Upload a recording to separate speakers acoustically with the local worker
          (faster-whisper segments + speaker embeddings). Requires the local diarization worker.
        </p>
        <label className="field">
          <span className="field-label">Audio for acoustic diarization</span>
          <input
            aria-label="Audio for acoustic diarization"
            type="file"
            accept="audio/wav,audio/mpeg,audio/mp4,audio/ogg,audio/flac,audio/webm"
            disabled={audioBusy}
            onChange={(event) => {
              setAudioFile(event.target.files?.[0] ?? null);
              setError(null);
            }}
          />
          {audioFile && <span className="field-hint">{audioFile.name}</span>}
        </label>
        <div className="creator-actions">
          <button type="submit" className="primary-button" disabled={audioBusy || !audioFile}>
            {audioBusy ? 'Diarizing audio…' : 'Diarize audio'}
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
          {result.turns.length > 0 && (
            <ul className="tt-log" aria-label="Scribe turns">
              {result.turns.slice(0, 30).map((turn) => (
                <li key={turn.order}>
                  <strong>
                    {turn.speaker}
                    {typeof turn.start_s === 'number' ? ` (${turn.start_s}s)` : ''}:
                  </strong>{' '}
                  {turn.text}
                </li>
              ))}
            </ul>
          )}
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
