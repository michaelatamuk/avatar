import { useEffect, useState } from 'react';
import type { ModeInfo, Persona } from '../types';

interface FirstRunTourProps {
  modes: ModeInfo[];
  personas: Persona[];
  activePersona: Persona | null;
  suggestions: string[];
  onSelectPersona: (personaId: string) => void | Promise<void>;
  onOpenPersonaStudio: () => void;
  onStarter: (text: string) => void;
  onFinish: () => void;
}

type MediaKind = 'audio' | 'video';
interface MediaCheck {
  ok: boolean;
  message: string;
}

const STEPS = ['Choose a persona', 'Face & voice', 'Mic & camera', 'First reply'];

export function FirstRunTour({
  modes,
  personas,
  activePersona,
  suggestions,
  onSelectPersona,
  onOpenPersonaStudio,
  onStarter,
  onFinish,
}: FirstRunTourProps) {
  const [step, setStep] = useState(0);
  const [testing, setTesting] = useState<MediaKind | null>(null);
  const [checks, setChecks] = useState<Partial<Record<MediaKind, MediaCheck>>>({});

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onFinish();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onFinish]);

  async function testMedia(kind: MediaKind) {
    if (testing) return;
    setTesting(kind);
    if (!navigator.mediaDevices?.getUserMedia) {
      setChecks((previous) => ({
        ...previous,
        [kind]: {
          ok: false,
          message: 'This browser does not support media capture here (HTTPS or localhost is required).',
        },
      }));
      setTesting(null);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia(
        kind === 'audio' ? { audio: true } : { video: true },
      );
      stream.getTracks().forEach((track) => track.stop());
      setChecks((previous) => ({
        ...previous,
        [kind]: {
          ok: true,
          message:
            kind === 'audio'
              ? 'Microphone works — the test stream was stopped immediately.'
              : 'Camera works — the preview was stopped immediately.',
        },
      }));
    } catch {
      setChecks((previous) => ({
        ...previous,
        [kind]: {
          ok: false,
          message:
            kind === 'audio'
              ? 'Microphone permission was not granted or no microphone was found.'
              : 'Camera permission was not granted or no camera was found.',
        },
      }));
    } finally {
      setTesting(null);
    }
  }

  const presets = personas.filter((persona) => persona.is_preset);
  const personaOptions = presets.length > 0 ? presets : personas;
  const modeLabel = (mode: string) =>
    modes.find((item) => item.id === mode)?.label ?? mode;
  const activeModeInfo = activePersona
    ? modes.find((item) => item.id === activePersona.mode)
    : null;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onFinish();
      }}
    >
      <div
        className="modal tour-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
      >
        <div className="modal-head">
          <div>
            <p className="eyebrow">Guided first run · about 3 minutes</p>
            <h2 id="tour-title">{STEPS[step]}</h2>
          </div>
          <button
            type="button"
            className="text-button"
            onClick={onFinish}
            aria-label="Skip the first-run tour"
          >
            Skip tour
          </button>
        </div>
        <ol className="tour-progress" aria-label="Tour steps">
          {STEPS.map((label, index) => (
            <li
              key={label}
              className={index === step ? 'is-current' : index < step ? 'is-done' : ''}
              aria-current={index === step ? 'step' : undefined}
            >
              <span>{index + 1}</span>
              {label}
            </li>
          ))}
        </ol>

        {step === 0 && (
          <div className="tour-step">
            <p className="field-hint">
              Every persona is also a mode. Pick one to start — presets are clone-free and work
              without a photo or voice sample.
            </p>
            <div className="tour-persona-grid">
              {personaOptions.map((persona) => (
                <button
                  key={persona.id}
                  type="button"
                  className={`tour-persona-card ${
                    activePersona?.id === persona.id ? 'is-active' : ''
                  }`}
                  onClick={() => void onSelectPersona(persona.id)}
                  aria-pressed={activePersona?.id === persona.id}
                >
                  <span className="tour-persona-mode">{modeLabel(persona.mode)}</span>
                  <strong>{persona.name}</strong>
                  <span className="note-meta">{persona.tagline}</span>
                </button>
              ))}
            </div>
            {activePersona && activeModeInfo && (
              <p className="field-hint">
                <strong>{activePersona.name}</strong> · {activeModeInfo.label}:{' '}
                {activeModeInfo.description}
              </p>
            )}
          </div>
        )}

        {step === 1 && (
          <div className="tour-step">
            <p className="field-hint">
              A photo and a custom voice are both optional. Preset voices never clone anyone, so
              you can start right away.
            </p>
            <ul className="tour-list">
              <li>
                <strong>Photo:</strong>{' '}
                {activePersona?.photo_url
                  ? 'a portrait is on file for lip-synced video replies.'
                  : 'none yet — the studio uses an illustrated presence instead.'}
              </li>
              <li>
                <strong>Voice:</strong>{' '}
                {activePersona?.voice_ready
                  ? 'a custom cloned voice with a stored consent record is on file.'
                  : 'using a preset voice (no voice cloning).'}
              </li>
              <li>
                <strong>Consent first:</strong> uploading a voice sample always requires an
                explicit “this is my voice or I have permission” confirmation; you can replace or
                delete the sample and its consent record at any time.
              </li>
              <li>
                <strong>You stay in control:</strong> the persona can be edited or deleted later,
                and consequential assistant actions always wait for your on-screen approval.
              </li>
            </ul>
            {activePersona && (
              <button
                type="button"
                className="ghost-button"
                onClick={onOpenPersonaStudio}
              >
                Open persona studio to add a photo or voice
              </button>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="tour-step">
            <p className="field-hint">
              Optional quick checks before your first call. Nothing is recorded or uploaded — any
              test stream is stopped immediately.
            </p>
            <div className="tour-media-grid">
              <div className="tour-media-card">
                <strong>Microphone</strong>
                <button
                  type="button"
                  className="ghost-button small-button"
                  onClick={() => void testMedia('audio')}
                  disabled={testing !== null}
                >
                  {testing === 'audio' ? 'Checking…' : 'Test microphone'}
                </button>
                {checks.audio && (
                  <p
                    className={checks.audio.ok ? 'tour-check-ok' : 'form-error'}
                    role="status"
                  >
                    {checks.audio.message}
                  </p>
                )}
              </div>
              <div className="tour-media-card">
                <strong>Camera</strong>
                <button
                  type="button"
                  className="ghost-button small-button"
                  onClick={() => void testMedia('video')}
                  disabled={testing !== null}
                >
                  {testing === 'video' ? 'Checking…' : 'Test camera'}
                </button>
                {checks.video && (
                  <p
                    className={checks.video.ok ? 'tour-check-ok' : 'form-error'}
                    role="status"
                  >
                    {checks.video.message}
                  </p>
                )}
              </div>
            </div>
            <p className="field-hint">
              You can skip these checks — text chat works without a camera or microphone.
            </p>
          </div>
        )}

        {step === 3 && (
          <div className="tour-step">
            <p className="field-hint">
              Pick a starter message for {activePersona?.name ?? 'your persona'} — it will be sent
              right away and you will see the first reply in the conversation. Or finish the tour
              and type your own.
            </p>
            <div className="suggestions tour-starters">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className="suggestion"
                  onClick={() => onStarter(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
            <p className="field-hint">
              Reopen this tour any time from the <strong>Tour</strong> button in the header.
            </p>
          </div>
        )}

        <div className="modal-actions tour-actions">
          {step > 0 ? (
            <button
              type="button"
              className="ghost-button"
              onClick={() => setStep((value) => Math.max(0, value - 1))}
            >
              Back
            </button>
          ) : (
            <span className="actions-spacer" />
          )}
          <span className="note-meta">
            Step {step + 1} of {STEPS.length}
          </span>
          {step < STEPS.length - 1 ? (
            <button
              type="button"
              className="primary-button"
              onClick={() => setStep((value) => value + 1)}
            >
              Next
            </button>
          ) : (
            <button type="button" className="primary-button" onClick={onFinish}>
              Finish tour
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
