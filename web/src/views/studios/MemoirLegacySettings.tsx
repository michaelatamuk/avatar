import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  memoirEstate,
  memoirSettings,
  updateMemoirEstate,
  updateMemoirSettings,
  type MemoirEstate,
} from '../../api/studios';

const TRIGGER_OPTIONS: { value: string; label: string; help: string }[] = [
  { value: 'none', label: 'No estate trigger', help: 'Nothing is released after death.' },
  {
    value: 'documented_instruction',
    label: 'Written instruction',
    help: 'Your verified executor and next of kin act on the written instruction below.',
  },
  {
    value: 'executor_request',
    label: 'Executor request',
    help: 'Your verified executor decides when the chapters may be opened.',
  },
  {
    value: 'incapacity',
    label: 'Incapacity',
    help: 'Your verified contacts may open the chapters if you can no longer speak for yourself.',
  },
];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function MemoirLegacySettings() {
  const [estate, setEstate] = useState<MemoirEstate | null>(null);
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [posthumous, setPosthumous] = useState(false);
  const [syntheticConsent, setSyntheticConsent] = useState(false);
  const [executorName, setExecutorName] = useState('');
  const [executorContact, setExecutorContact] = useState('');
  const [kinName, setKinName] = useState('');
  const [kinContact, setKinContact] = useState('');
  const [trigger, setTrigger] = useState('none');
  const [instruction, setInstruction] = useState('');
  const [retentionYears, setRetentionYears] = useState(10);
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([memoirEstate(), memoirSettings().catch(() => null)])
      .then(([estateData, settingsData]) => {
        if (cancelled) return;
        setEstate(estateData);
        setPosthumous(estateData.posthumous_playback_enabled);
        setExecutorName(estateData.executor_name);
        setExecutorContact(estateData.executor_contact);
        setKinName(estateData.trusted_contact_name);
        setKinContact(estateData.trusted_contact_contact);
        setTrigger(estateData.trigger);
        setInstruction(estateData.documented_instruction);
        setRetentionYears(estateData.retention_years);
        if (settingsData) setSyntheticConsent(settingsData.synthetic_answers_consent);
      })
      .catch((caught) => {
        if (!cancelled) setError(errorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function save() {
    if (saving || !confirmed) return;
    setSaving(true);
    setError(null);
    setSavedMessage(null);
    try {
      const updated = await updateMemoirEstate({
        posthumous_playback_enabled: posthumous,
        trigger,
        retention_years: retentionYears,
        executor_name: executorName,
        executor_contact: executorContact,
        trusted_contact_name: kinName,
        trusted_contact_contact: kinContact,
        documented_instruction: instruction,
      });
      await updateMemoirSettings({ synthetic_answers_consent: syntheticConsent });
      setEstate(updated);
      setSavedMessage('Legacy settings saved. Posthumous playback is ' + (updated.posthumous_playback_enabled ? 'on.' : 'off.'));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  const triggerInfo = TRIGGER_OPTIONS.find((option) => option.value === trigger);

  return (
    <div className="memoir-legacy">
      <div className="studios-breadcrumb">
        <Link to="/studios/memoir">← Your memoir book</Link>
      </div>
      <header className="studios-view-head">
        <p className="eyebrow">Memoir Studio · Legacy settings</p>
        <h1>Decide what happens to your book</h1>
        <p className="studios-shelf-sub">
          Three short steps in plain language. Posthumous playback starts off and stays off unless
          you turn it on and confirm.
        </p>
      </header>

      <ol className="memoir-wizard-steps" aria-label="Legacy wizard steps">
        {['Understand', 'Choose your people', 'Confirm'].map((label, index) => {
          const value = index + 1;
          return (
            <li
              key={label}
              className={`memoir-wizard-step ${step === value ? 'is-current' : ''} ${
                step > value ? 'is-done' : ''
              }`.trim()}
              aria-current={step === value ? 'step' : undefined}
            >
              <span>{value}</span> {label}
            </li>
          );
        })}
      </ol>

      {loading ? (
        <p className="field-hint">Loading legacy settings…</p>
      ) : (
        <section className="memoir-legacy-card">
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          {step === 1 && (
            <div className="memoir-wizard-panel">
              <h2>What each choice means</h2>
              <ul className="memoir-consequences">
                <li>
                  <strong>Posthumous playback off</strong>
                  <span>
                    {estate?.consequences.posthumous_off ??
                      'Nothing plays after death unless you turn this on and record a verified executor.'}
                  </span>
                </li>
                <li>
                  <strong>Posthumous playback on</strong>
                  <span>
                    {estate?.consequences.posthumous_on ??
                      'After the recorded trigger, your verified executor or next of kin can open your chapters.'}
                  </span>
                </li>
                <li>
                  <strong>Real recording (original voice)</strong>
                  <span>
                    {estate?.consequences.real_recording ?? 'Family hears your own recorded voice.'}
                  </span>
                </li>
                <li>
                  <strong>Generated in style</strong>
                  <span>
                    {estate?.consequences.generated_in_style ??
                      'Family hears a synthetic voice generated in your style, always labelled as not the real recording.'}
                  </span>
                </li>
              </ul>
              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={posthumous}
                  onChange={(event) => setPosthumous(event.target.checked)}
                />
                <span>Allow posthumous playback after a recorded trigger (off by default).</span>
              </label>
              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={syntheticConsent}
                  onChange={(event) => setSyntheticConsent(event.target.checked)}
                />
                <span>
                  Allow generated-in-style answers, always labelled synthetic and never the
                  default.
                </span>
              </label>
              <div className="persona-action-row">
                <button type="button" className="primary-button" onClick={() => setStep(2)}>
                  Continue
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="memoir-wizard-panel">
              <h2>Executor and next of kin</h2>
              <p className="field-hint">
                An executor or next-of-kin contact is only used for the trigger you choose. Names
                and contacts stay in this studio folder.
              </p>
              <label className="field">
                <span className="field-label">Executor name</span>
                <input
                  type="text"
                  value={executorName}
                  maxLength={120}
                  onChange={(event) => setExecutorName(event.target.value)}
                  placeholder="Who you trust to carry out your instruction"
                />
              </label>
              <label className="field">
                <span className="field-label">Executor contact</span>
                <input
                  type="text"
                  value={executorContact}
                  maxLength={160}
                  onChange={(event) => setExecutorContact(event.target.value)}
                  placeholder="Email or phone"
                />
              </label>
              <label className="field">
                <span className="field-label">Next-of-kin name</span>
                <input
                  type="text"
                  value={kinName}
                  maxLength={120}
                  onChange={(event) => setKinName(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Next-of-kin contact</span>
                <input
                  type="text"
                  value={kinContact}
                  maxLength={160}
                  onChange={(event) => setKinContact(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Trigger</span>
                <select value={trigger} onChange={(event) => setTrigger(event.target.value)}>
                  {TRIGGER_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <span className="field-hint">{triggerInfo?.help}</span>
              </label>
              <label className="field">
                <span className="field-label">Written instruction</span>
                <textarea
                  rows={3}
                  value={instruction}
                  maxLength={500}
                  onChange={(event) => setInstruction(event.target.value)}
                  placeholder="Plain-language instruction for your executor"
                />
              </label>
              <label className="field">
                <span className="field-label">Keep chapters for (years)</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={retentionYears}
                  onChange={(event) => setRetentionYears(Number(event.target.value) || 1)}
                />
              </label>
              <div className="persona-action-row">
                <button type="button" className="primary-button" onClick={() => setStep(3)}>
                  Review
                </button>
                <button type="button" className="text-button" onClick={() => setStep(1)}>
                  Back
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="memoir-wizard-panel">
              <h2>Confirm your legacy settings</h2>
              <dl className="memoir-confirm-list">
                <div>
                  <dt>Posthumous playback</dt>
                  <dd>{posthumous ? 'On (requires the trigger and verified contacts)' : 'Off (default)'}</dd>
                </div>
                <div>
                  <dt>Generated-in-style answers</dt>
                  <dd>{syntheticConsent ? 'Allowed, always labelled synthetic' : 'Off'}</dd>
                </div>
                <div>
                  <dt>Executor</dt>
                  <dd>{executorName ? `${executorName} · ${executorContact || 'no contact yet'}` : 'Not set'}</dd>
                </div>
                <div>
                  <dt>Next of kin</dt>
                  <dd>{kinName ? `${kinName} · ${kinContact || 'no contact yet'}` : 'Not set'}</dd>
                </div>
                <div>
                  <dt>Trigger</dt>
                  <dd>{triggerInfo?.label ?? trigger}</dd>
                </div>
                <div>
                  <dt>Written instruction</dt>
                  <dd>{instruction || 'None'}</dd>
                </div>
                <div>
                  <dt>Keep chapters for</dt>
                  <dd>{retentionYears} years</dd>
                </div>
              </dl>
              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                />
                <span>I have read the consequences and want to save these legacy settings.</span>
              </label>
              {savedMessage && (
                <p className="settings-saved" role="status">
                  {savedMessage}
                </p>
              )}
              <div className="persona-action-row">
                <button
                  type="button"
                  className="primary-button"
                  disabled={!confirmed || saving}
                  onClick={() => void save()}
                >
                  {saving ? 'Saving…' : 'Save legacy settings'}
                </button>
                <button type="button" className="text-button" onClick={() => setStep(2)}>
                  Back
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
