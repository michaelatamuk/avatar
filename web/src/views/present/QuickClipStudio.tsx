import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { usePersonas } from '../../state/PersonasProvider';
import { useVoice } from '../../state/VoiceProvider';
import { useToast } from '../../ui/Toast';
import { createPhotoClip } from './quickClip';

const DEFAULT_LINE = 'Hi! I just made my first talking clip in Avatar.';
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function QuickClipStudio() {
  const navigate = useNavigate();
  const { personas, createPersona, uploadPersonaPhoto } = usePersonas();
  const { voices, defaultVoiceId } = useVoice();
  const { showToast } = useToast();

  const [step, setStep] = useState<1 | 2>(1);
  const [photo, setPhoto] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [line, setLine] = useState(DEFAULT_LINE);
  const [voiceId, setVoiceId] = useState('');
  const [aspect, setAspect] = useState<'9:16' | '16:9' | 'original'>('9:16');
  const [captionsOn, setCaptionsOn] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (voiceId) return;
    const preferred =
      voices.find((voice) => voice.id === 'aiden') ??
      voices.find((voice) => /male/i.test(voice.name) && !/female/i.test(voice.name)) ??
      voices.find((voice) => voice.id === defaultVoiceId) ??
      voices[0];
    setVoiceId(preferred?.id ?? 'default');
  }, [voiceId, voices, defaultVoiceId]);

  useEffect(() => {
    if (!photo) {
      setPreviewUrl(null);
      return;
    }
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreviewUrl(url);
    return () => {
      if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
    };
  }, [photo]);

  function choosePhoto(file: File | null) {
    setError(null);
    if (!file) {
      setPhoto(null);
      return;
    }
    if (file.type && !PHOTO_TYPES.includes(file.type)) {
      setError('Choose a JPG, PNG or WebP photo.');
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError('That photo is larger than 8 MB. Choose a smaller one.');
      return;
    }
    setPhoto(file);
  }

  async function createClip(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !photo || !line.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const job = await createPhotoClip(
        { personas, createPersona, uploadPersonaPhoto },
        { photo, line, voiceId, aspect, captionsOn },
      );
      showToast('Your clip is rendering', 'success');
      navigate(`/present/${encodeURIComponent(job.id)}?quick=1`);
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <div className="quick-clip">
      <header className="quick-clip-head">
        <p className="eyebrow">Photo clip · the fastest way to play</p>
        <h1>Turn your photo into a talking clip.</h1>
        <p className="quick-clip-sub">
          Upload one photo, type one line and get a lip-sync clip in about a minute. Your photo
          becomes a persona you can rename, give your voice to, or keep playing with.
        </p>
      </header>

      <ol className="quick-clip-steps" aria-label="Photo clip steps">
        <li className={step === 1 ? 'is-current' : 'is-done'} aria-current={step === 1 ? 'step' : undefined}>
          <span>1</span> Your photo
        </li>
        <li className={step === 2 ? 'is-current' : ''} aria-current={step === 2 ? 'step' : undefined}>
          <span>2</span> One line &amp; clip
        </li>
      </ol>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {step === 1 ? (
        <section className="quick-clip-card" aria-label="Photo step">
          <label className="quick-clip-drop" htmlFor="quick-clip-photo">
            <span className="start-photo-pick-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="16" rx="4" />
                <circle cx="9" cy="10" r="2" />
                <path d="M4 17l5-4 4 3 3-2 4 3" />
              </svg>
            </span>
            <input
              id="quick-clip-photo"
              className="start-photo-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="Choose your photo"
              onChange={(event) => choosePhoto(event.target.files?.[0] ?? null)}
            />
            <span className="start-photo-pick-cta">Upload a photo</span>
            <span className="field-hint">
              A clear, front-facing face works best. JPG, PNG or WebP, up to 8 MB.
            </span>
          </label>
          {previewUrl && (
            <figure className="quick-clip-preview">
              <img src={previewUrl} alt="Your photo preview" />
              <figcaption>{photo?.name}</figcaption>
            </figure>
          )}
          <div className="persona-action-row">
            <button
              type="button"
              className="primary-button"
              disabled={!photo}
              onClick={() => setStep(2)}
            >
              Continue with this photo
            </button>
            <Link className="text-button" to="/present">
              Use full studio instead
            </Link>
          </div>
        </section>
      ) : (
        <form className="quick-clip-card" aria-label="One line and clip settings" onSubmit={(event) => void createClip(event)}>
          <div className="quick-clip-photo-strip">
            {previewUrl ? <img src={previewUrl} alt="Your chosen photo" /> : null}
            <button type="button" className="text-button" onClick={() => setStep(1)}>
              Change photo
            </button>
          </div>
          <label className="field">
            <span className="field-label">One line to say</span>
            <textarea
              rows={3}
              value={line}
              maxLength={500}
              onChange={(event) => setLine(event.target.value)}
              required
            />
          </label>
          <div className="quick-clip-row">
            <label className="field">
              <span className="field-label">Voice</span>
              <select value={voiceId} onChange={(event) => setVoiceId(event.target.value)}>
                {(voices.length > 0 ? voices : [{ id: 'default', name: 'Default voice' }]).map(
                  (voice) => (
                    <option key={voice.id} value={voice.id}>
                      {voice.name}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Frame</span>
              <select
                value={aspect}
                onChange={(event) =>
                  setAspect(event.target.value as '9:16' | '16:9' | 'original')
                }
              >
                <option value="9:16">9:16 · vertical (Reels, Shorts)</option>
                <option value="16:9">16:9 · wide</option>
                <option value="original">Keep photo shape</option>
              </select>
            </label>
          </div>
          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={captionsOn}
              onChange={(event) => setCaptionsOn(event.target.checked)}
            />
            <span>Burn in captions</span>
          </label>
          <p className="field-hint">
            Every clip carries the visible AI-generated label, watermark and signed provenance. You
            can download the MP4 or share a read-only link on the result page.
          </p>
          {busy && (
            <p className="settings-saved" role="status">
              Creating your star and rendering the clip…
            </p>
          )}
          <div className="persona-action-row">
            <button
              type="submit"
              className="primary-button"
              disabled={busy || !line.trim() || !photo}
            >
              {busy ? 'Creating your clip…' : 'Create my clip'}
            </button>
            <button type="button" className="text-button" onClick={() => setStep(1)}>
              Back
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
