import { useRef, useState } from 'react';
import { revoiceSpeech, type RevoiceClip } from '../../api/revoice';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function RevoicePanel() {
  const [audio, setAudio] = useState<File | null>(null);
  const [voiceId, setVoiceId] = useState('');
  const [consent, setConsent] = useState(false);
  const [clip, setClip] = useState<RevoiceClip | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function chooseAudio(next: File | null) {
    setError(null);
    setClip(null);
    setAudio(next);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!audio || !consent || busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await revoiceSpeech({ audio, voiceId, consentConfirmed: consent });
      setClip(next);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="creator-card revoice-panel" aria-label="Revoice a speech clip">
      <p className="eyebrow">Revoice</p>
      <h2>Revoice a speech clip</h2>
      <p className="field-hint">
        Convert a speech recording locally with the voice-conversion worker. Needs a local worker;
        no fake output is created when it is unavailable.
      </p>
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Speech audio</span>
          <input
            ref={inputRef}
            type="file"
            accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac"
            onChange={(event) => chooseAudio(event.target.files?.[0] ?? null)}
          />
          {audio && <span className="field-hint">{audio.name}</span>}
        </label>
        <label className="field">
          <span className="field-label">Target voice ID (optional)</span>
          <input
            type="text"
            value={voiceId}
            maxLength={80}
            onChange={(event) => setVoiceId(event.target.value)}
            placeholder="default"
          />
        </label>
        <label className="field">
          <span className="field-label">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
            />{' '}
            I have the right to use this recording and consent to local voice conversion
          </span>
        </label>
        <div className="creator-actions">
          <button
            type="submit"
            className="primary-button"
            disabled={!audio || !consent || busy}
          >
            {busy ? 'Revoicing…' : 'Revoice speech'}
          </button>
        </div>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {clip && (
        <div className="revoice-result">
          <div className="creator-result-head">
            <div>
              <strong>Voice: {clip.voice_id}</strong>
              <p className="field-hint">{clip.bytes} bytes</p>
            </div>
            <span className="imagine-badge">{clip.label}</span>
          </div>
          <div className="creator-audio">
            <audio controls src={clip.audio_url} aria-label="Revoiced speech" />
            <a
              className="ui-button ui-button-secondary"
              href={clip.audio_url}
              download={`revoice-${clip.id}.wav`}
            >
              Download WAV
            </a>
          </div>
          <p className="creator-note">{clip.note}</p>
        </div>
      )}
    </section>
  );
}
