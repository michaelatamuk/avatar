import { useState, type FormEvent } from 'react';
import { api } from '../api';
import type { AuthStatus } from '../types';

interface AuthScreenProps {
  status: AuthStatus;
  onAuthed: () => void;
}

export function AuthScreen({ status, onAuthed }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canRegister = status.registration_open;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'register') {
        await api.authRegister(username, password);
      } else {
        await api.authLogin(username, password);
      }
      onAuthed();
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  }

  function switchMode(next: 'login' | 'register') {
    setMode(next);
    setError(null);
  }

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="brand auth-brand">
          <div className="brand-mark" aria-hidden="true">
            <span />
          </div>
          <div>
            <div className="brand-name">AVATAR</div>
            <div className="brand-tag">your AI character studio</div>
          </div>
        </div>
        <p className="eyebrow">{mode === 'login' ? 'Welcome back' : 'Create your account'}</p>
        <h1>{mode === 'login' ? 'Sign in to this Avatar studio' : 'Set up this Avatar studio'}</h1>
        <p className="field-hint">
          {mode === 'register'
            ? 'The first account becomes the owner. Everything stays on this server.'
            : 'This hosted Avatar instance requires an account. Your conversations stay on its server.'}
        </p>
        <div className="auth-tabs" role="tablist" aria-label="Account action">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`auth-tab ${mode === 'login' ? 'is-active' : ''}`}
            onClick={() => switchMode('login')}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`auth-tab ${mode === 'register' ? 'is-active' : ''}`}
            onClick={() => switchMode('register')}
            disabled={!canRegister}
            title={canRegister ? undefined : 'Registration is closed by the owner'}
          >
            Create account
          </button>
        </div>
        <form className="auth-form" onSubmit={submit}>
          <label className="field">
            <span className="field-label">Username</span>
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              minLength={3}
              maxLength={32}
              required
            />
          </label>
          <label className="field">
            <span className="field-label">Password</span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              minLength={mode === 'register' ? 8 : 1}
              maxLength={200}
              required
            />
            {mode === 'register' && (
              <span className="field-hint">At least 8 characters. Stored hashed on this server.</span>
            )}
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="primary-button auth-submit" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>
      </div>
    </div>
  );
}
