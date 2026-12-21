import { useState } from 'react';
import { analyzeSense, analyzeSenseAudio, analyzeSenseFace, type SenseResult } from '../../api/sense';

const FALLBACK_NOTE =
  'No audio/face model; needs local emotion/prosody worker for real signals';
const AUDIO_NOTE =
  'Audio emotion/prosody needs local audio emotion/prosody worker; no fake scores are produced.';
const FACE_NOTE =
  'Face/posture/eye-contact signals need local face-signals worker; no fake face signals are produced.';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function SensePanel({ compact = false }: { compact?: boolean }) {
  const [text, setText] = useState('');
  const [duration, setDuration] = useState('');
  const [result, setResult] = useState<SenseResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [faceFile, setFaceFile] = useState<File | null>(null);
  const [mediaBusy, setMediaBusy] = useState<'audio' | 'face' | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);

  async function handleAudioSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!audioFile || mediaBusy) return;
    setMediaBusy('audio');
    setMediaError(null);
    try {
      await analyzeSenseAudio(audioFile);
    } catch (caught) {
      setMediaError(errorMessage(caught));
    } finally {
      setMediaBusy(null);
    }
  }

  async function handleFaceSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!faceFile || mediaBusy) return;
    setMediaBusy('face');
    setMediaError(null);
    try {
      await analyzeSenseFace(faceFile);
    } catch (caught) {
      setMediaError(errorMessage(caught));
    } finally {
      setMediaBusy(null);
    }
  }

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

      <div className="sense-media-gates">
        <form className="creator-form" onSubmit={(event) => void handleAudioSubmit(event)}>
          <p className="eyebrow">Sense - Audio emotion/prosody</p>
          <p className="field-hint">
            <span className="imagine-badge">Needs local audio emotion/prosody worker</span> {AUDIO_NOTE}
          </p>
          <label className="field">
            <span className="field-label">Audio clip for emotion analysis</span>
            <input
              aria-label="Audio clip for emotion analysis"
              type="file"
              accept="audio/wav,audio/mpeg,audio/mp4,audio/ogg,audio/flac,audio/webm"
              disabled={mediaBusy !== null}
              onChange={(event) => {
                setAudioFile(event.target.files?.[0] ?? null);
                setMediaError(null);
              }}
            />
          </label>
          <div className="creator-actions">
            <button type="submit" className="primary-button" disabled={mediaBusy !== null || !audioFile}>
              {mediaBusy === 'audio' ? 'Checking local worker...' : 'Analyze audio emotion'}
            </button>
          </div>
        </form>

        <form className="creator-form" onSubmit={(event) => void handleFaceSubmit(event)}>
          <p className="eyebrow">Sense - Face signals</p>
          <p className="field-hint">
            <span className="imagine-badge">Needs local face-signals worker</span> {FACE_NOTE}
          </p>
          <label className="field">
            <span className="field-label">Image or video for face signals</span>
            <input
              aria-label="Image or video for face signals"
              type="file"
              accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime"
              disabled={mediaBusy !== null}
              onChange={(event) => {
                setFaceFile(event.target.files?.[0] ?? null);
                setMediaError(null);
              }}
            />
          </label>
          <div className="creator-actions">
            <button type="submit" className="primary-button" disabled={mediaBusy !== null || !faceFile}>
              {mediaBusy === 'face' ? 'Checking local worker...' : 'Analyze face signals'}
            </button>
          </div>
        </form>
        {mediaError && (
          <p className="form-error" role="alert">
            {mediaError}
          </p>
        )}
      </div>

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
