import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';

const PROMPT = 'What is a smell, sound or place from your childhood that you remember vividly?';

export function MemoirWelcome() {
  const [consent, setConsent] = useState(false);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function saveFirstMemory(event: React.FormEvent) {
    event.preventDefault();
    if (!consent || !answer.trim() || busy) return;
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      await api.createNote(`Memoir first memory\n\nPrompt: ${PROMPT}\n\n${answer.trim()}`);
      setStatus('Saved to Library → Notes. You can come back to this memory anytime.');
      setAnswer('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save this memory yet.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="welcome-screen">
      <header className="welcome-screen-brand">
        <span className="brand-mark" aria-hidden="true">
          <span />
        </span>
        <div>
          <div className="brand-name">AVATAR</div>
          <div className="brand-tag">Memoir · first memory</div>
        </div>
      </header>
      <main className="welcome-screen-main welcome-memoir-main">
        <p className="eyebrow">Before you begin</p>
        <h1>Your memories stay yours.</h1>
        <p className="welcome-screen-sub">
          Recordings and typed answers are kept in your studio. You choose what to keep, and you
          can delete a memory at any time. Typing works just as well as speaking.
        </p>
        <form className="welcome-memoir-form" onSubmit={(event) => void saveFirstMemory(event)}>
          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
            />
            <span>I understand how my memories are stored and I want to start my first memory.</span>
          </label>
          <label className="field">
            <span className="field-label">First prompt</span>
            <span className="welcome-memoir-prompt">{PROMPT}</span>
            <textarea
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
              rows={4}
              maxLength={4000}
              disabled={!consent || busy}
              placeholder="Type as much or as little as you like."
            />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {status && (
            <p className="settings-saved" role="status">
              {status}
            </p>
          )}
          <div className="persona-action-row">
            <button
              type="submit"
              className="primary-button"
              disabled={!consent || !answer.trim() || busy}
            >
              {busy ? 'Saving...' : 'Save my first memory'}
            </button>
            <Link className="text-button" to="/welcome">
              Choose something else
            </Link>
            <Link className="text-button" to="/library?tab=notes">
              Open Library notes
            </Link>
          </div>
        </form>
      </main>
    </div>
  );
}
