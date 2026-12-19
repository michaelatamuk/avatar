import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { usePersonas } from '../../state/PersonasProvider';
import { useVoice } from '../../state/VoiceProvider';
import { useToast } from '../../ui/Toast';
import { createPhotoClip } from '../present/quickClip';

const DEFAULT_LINE = 'Hi! I just made my first talking clip in Avatar.';
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

/**
 * Minimal first screen for a new visitor: one photo, one line, one clip. No sidebar, no
 * personas, no history, no plans — the full studio lives behind "Open full studio".
 */
export function StartView() {
  const navigate = useNavigate();
  const { personas, createPersona, uploadPersonaPhoto } = usePersonas();
  const { voices, defaultVoiceId } = useVoice();
  const { showToast } = useToast();
  const [photo, setPhoto] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [line, setLine] = useState(DEFAULT_LINE);
  const [voiceChoice, setVoiceChoice] = useState<'male' | 'female'>('male');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const maleVoice =
    voices.find((voice) => voice.id === 'aiden') ??
    voices.find((voice) => /male/i.test(voice.name) && !/female/i.test(voice.name)) ??
    voices[0];
  const femaleVoice =
    voices.find((voice) => voice.id === 'vivian') ??
    voices.find((voice) => /female/i.test(voice.name)) ??
    voices[0];
  const selectedVoiceId =
    voiceChoice === 'male'
      ? maleVoice?.id ?? 'aiden'
      : femaleVoice?.id ?? defaultVoiceId ?? 'vivian';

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
    if (!file) return;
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
        {
          photo,
          line,
          voiceId: selectedVoiceId,
          aspect: '9:16',
          captionsOn: true,
        },
      );
      showToast('Your clip is rendering', 'success');
      navigate(`/present/${encodeURIComponent(job.id)}?quick=1`);
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <div className="start-landing">
      <header className="start-landing-top">
        <div className="start-brand">
          <span className="brand-mark" aria-hidden="true">
            <span />
          </span>
          <div>
            <div className="brand-name">AVATAR</div>
            <div className="brand-tag">The Living Studio</div>
          </div>
        </div>
        <Link className="start-studio-link" to="/home">
          Open full studio →
        </Link>
      </header>

      <main className="start-landing-main">
        <p className="eyebrow">Photo clip · about a minute</p>
        <h1>Turn your photo into a talking clip.</h1>
        <p className="start-landing-sub">Upload a photo. Type one line. Get a lip-sync clip.</p>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        {!photo ? (
          <label
            className="start-photo-pick"
            htmlFor="start-photo-input"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              choosePhoto(event.dataTransfer.files?.[0] ?? null);
            }}
          >
            <input
              id="start-photo-input"
              className="start-photo-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="Choose your photo"
              onChange={(event) => choosePhoto(event.target.files?.[0] ?? null)}
            />
            <span className="start-photo-pick-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="16" rx="4" />
                <circle cx="9" cy="10" r="2" />
                <path d="M4 17l5-4 4 3 3-2 4 3" />
              </svg>
            </span>
            <span className="start-photo-pick-cta">Upload a photo</span>
            <span className="start-photo-pick-hint">or drag &amp; drop it here · JPG, PNG or WebP</span>
          </label>
        ) : (
          <form className="start-clip-form" onSubmit={(event) => void createClip(event)}>
            <div className="start-clip-photo">
              {previewUrl && <img src={previewUrl} alt="Your photo preview" />}
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setPhoto(null);
                  setError(null);
                }}
              >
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
            <div className="start-voice-pick">
              <span className="field-label">Voice</span>
              <div className="start-voice-options" role="radiogroup" aria-label="Voice">
                <button
                  type="button"
                  role="radio"
                  aria-checked={voiceChoice === 'male'}
                  className={`start-voice-option ${voiceChoice === 'male' ? 'is-active' : ''}`.trim()}
                  onClick={() => setVoiceChoice('male')}
                >
                  Man&apos;s voice
                  <small>{maleVoice?.id ?? 'aiden'}</small>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={voiceChoice === 'female'}
                  className={`start-voice-option ${voiceChoice === 'female' ? 'is-active' : ''}`.trim()}
                  onClick={() => setVoiceChoice('female')}
                >
                  Woman&apos;s voice
                  <small>{femaleVoice?.id ?? 'vivian'}</small>
                </button>
              </div>
            </div>
            {busy && (
              <p className="settings-saved" role="status">
                Creating your clip…
              </p>
            )}
            <button
              type="submit"
              className="primary-button start-create-button"
              disabled={busy || !line.trim()}
            >
              {busy ? 'Creating your clip…' : 'Create my clip'}
            </button>
            <p className="field-hint">
              Vertical 9:16, captions burned in, labelled AI-generated. You can change voice and
              frame later in the full studio.
            </p>
          </form>
        )}
      </main>

      <footer className="start-landing-foot">
        Photo → clip. After your first clip: voice, live call, Practice, Ask and Studios live
        inside the full studio.
      </footer>
    </div>
  );
}
