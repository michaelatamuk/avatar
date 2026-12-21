import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  createReminiscenceSession,
  reminiscenceSessions,
  reminiscenceSettings,
  reminiscenceStats,
  reminiscenceThemes,
  updateReminiscenceSettings,
  type ReminiscenceSession,
  type ReminiscenceSettings,
  type ReminiscenceStats,
  type ReminiscenceTheme,
} from '../../api/studios';
import { SensePanel } from '../tools/SensePanel';
import { CleanRecording } from './PodcastStudio';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function CareRunner() {
  const [themes, setThemes] = useState<ReminiscenceTheme[]>([]);
  const [settings, setSettings] = useState<ReminiscenceSettings | null>(null);
  const [stats, setStats] = useState<ReminiscenceStats | null>(null);
  const [sessions, setSessions] = useState<ReminiscenceSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [themeId, setThemeId] = useState('childhood');
  const [staffName, setStaffName] = useState('');
  const [musicTitle, setMusicTitle] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [transcript, setTranscript] = useState('');
  const [handoffNotes, setHandoffNotes] = useState('');
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [lastSession, setLastSession] = useState<ReminiscenceSession | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [themeData, settingsData, statsData, sessionData] = await Promise.all([
        reminiscenceThemes(),
        reminiscenceSettings(),
        reminiscenceStats(),
        reminiscenceSessions(),
      ]);
      setThemes(themeData.themes);
      if (themeData.themes.length > 0) setThemeId(themeData.themes[0].id);
      setSettings(settingsData);
      setStaffName(settingsData.staff_name);
      setStats(statsData);
      setSessions(sessionData.sessions);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedTheme = useMemo(
    () => themes.find((theme) => theme.id === themeId) ?? null,
    [themes, themeId],
  );

  async function toggleRetention(enabled: boolean) {
    try {
      const updated = await updateReminiscenceSettings({ transcript_retention: enabled });
      setSettings(updated);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function completeSession(event: React.FormEvent) {
    event.preventDefault();
    if (running) return;
    if (!staffName.trim()) {
      setRunError('Add the staff member facilitating this session.');
      return;
    }
    setRunning(true);
    setRunError(null);
    try {
      const saved = await createReminiscenceSession({
        theme: themeId,
        staff_name: staffName.trim(),
        transcript: transcript.trim(),
        music_title: musicTitle.trim(),
        handoff_notes: handoffNotes.trim(),
        photo,
      });
      setLastSession(saved);
      setTranscript('');
      setHandoffNotes('');
      setMusicTitle('');
      setPhoto(null);
      const [statsData, sessionData, settingsData] = await Promise.all([
        reminiscenceStats(),
        reminiscenceSessions(),
        updateReminiscenceSettings({ staff_name: staffName.trim() }),
      ]);
      setStats(statsData);
      setSessions(sessionData.sessions);
      setSettings(settingsData);
    } catch (caught) {
      setRunError(errorMessage(caught));
    } finally {
      setRunning(false);
    }
  }

  const retentionOn = Boolean(settings?.transcript_retention);

  return (
    <div className="care-runner">
      <div className="studios-breadcrumb">
        <Link to="/studios">← All studios</Link>
      </div>
      <header className="studios-view-head">
        <p className="eyebrow">Care settings · staff-facilitated</p>
        <h1>Reminiscence session runner</h1>
        <p className="studios-shelf-sub">
          Sit beside the resident, pick a theme and let the prompts guide a calm conversation. The
          camera is always off, and only usage counts are kept unless staff opt in to notes.
        </p>
      </header>

      <div className="care-assurance" role="note">
        <span className="memoir-mode-badge">Camera recording: always off</span>
        <span className="memoir-mode-badge">Usage stats only by default</span>
        <span className="memoir-mode-badge">Short, break-friendly sessions</span>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="field-hint">Loading themes…</p>}

      <div className="care-grid">
        <section className="care-card" aria-label="Choose a theme">
          <p className="eyebrow">Step 1</p>
          <h2>Choose a theme</h2>
          <div className="care-theme-grid" role="radiogroup" aria-label="Reminiscence themes">
            {themes.map((theme) => (
              <button
                key={theme.id}
                type="button"
                role="radio"
                aria-checked={themeId === theme.id}
                className={`care-theme-card ${themeId === theme.id ? 'is-active' : ''}`.trim()}
                onClick={() => setThemeId(theme.id)}
              >
                <strong>{theme.title}</strong>
                <span className="field-hint">{theme.music_hint}</span>
              </button>
            ))}
          </div>
          {selectedTheme && (
            <div className="care-prompts">
              <h3>Prompts for {selectedTheme.title}</h3>
              <ul>
                {selectedTheme.prompts.map((prompt) => (
                  <li key={prompt}>{prompt}</li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="care-card" aria-label="Session details">
          <p className="eyebrow">Step 2</p>
          <h2>Bring a photo, a song or just words</h2>
          <form className="care-form" onSubmit={(event) => void completeSession(event)}>
            <label className="field">
              <span className="field-label">Staff member</span>
              <input
                type="text"
                value={staffName}
                maxLength={120}
                onChange={(event) => setStaffName(event.target.value)}
                placeholder="Who is facilitating today"
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Music title (optional)</span>
              <input
                type="text"
                value={musicTitle}
                maxLength={120}
                onChange={(event) => setMusicTitle(event.target.value)}
                placeholder="A song chosen together"
              />
            </label>
            <label className="field">
              <span className="field-label">Photo (optional)</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
              />
            </label>
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={retentionOn}
                onChange={(event) => void toggleRetention(event.target.checked)}
              />
              <span>
                Keep transcripts and handoff notes for this studio (off by default — usage counts
                only).
              </span>
            </label>
            <label className="field">
              <span className="field-label">
                Conversation notes {retentionOn ? '(kept)' : '(not stored — used for counts only)'}
              </span>
              <textarea
                rows={4}
                value={transcript}
                maxLength={4000}
                onChange={(event) => setTranscript(event.target.value)}
                placeholder="Type short prompts or what the resident chose to share."
              />
            </label>
            <label className="field">
              <span className="field-label">Handoff notes for the next carer</span>
              <textarea
                rows={3}
                value={handoffNotes}
                maxLength={600}
                onChange={(event) => setHandoffNotes(event.target.value)}
                placeholder="Mood, what helped, what to try next time"
              />
              {!retentionOn && (
                <span className="field-hint">
                  Notes appear in the handoff card below to copy; they are only saved in the studio
                  when record retention is on.
                </span>
              )}
            </label>
            {runError && (
              <p className="form-error" role="alert">
                {runError}
              </p>
            )}
            <button type="submit" className="primary-button" disabled={running}>
              {running ? 'Saving handoff…' : 'Complete session & handoff'}
            </button>
          </form>
        </section>
      </div>

      <CleanRecording />

      <details className="creator-card care-sense-card" aria-label="Conversation signals (basic)">
        <summary>
          <strong>Check conversation signals (basic, non-clinical)</strong>
        </summary>
        <SensePanel compact />
      </details>

      {lastSession && (
        <section className="care-handoff-card" aria-label="Handoff card" role="status">
          <p className="eyebrow">Handoff card</p>
          <h2>
            {lastSession.staff_name} · {lastSession.handoff.summary}
          </h2>
          <dl className="memoir-confirm-list">
            <div>
              <dt>Retention</dt>
              <dd>{lastSession.handoff.retention}</dd>
            </div>
            <div>
              <dt>Camera recording</dt>
              <dd>{lastSession.handoff.camera_recording ? 'On' : 'Off (always off in this runner)'}</dd>
            </div>
            <div>
              <dt>Follow-up</dt>
              <dd>{lastSession.handoff.follow_up}</dd>
            </div>
            {lastSession.handoff.notes && (
              <div>
                <dt>Handoff notes (copy for the next carer)</dt>
                <dd>{lastSession.handoff.notes}</dd>
              </div>
            )}
          </dl>
        </section>
      )}

      <section className="care-card" aria-label="Usage stats">
        <p className="eyebrow">Usage stats only</p>
        <h2>Care setting summary</h2>
        <div className="docent-report-stats">
          <div>
            <strong>{stats?.sessions_total ?? 0}</strong>
            <span>sessions</span>
          </div>
          <div>
            <strong>{stats?.transcripts_retained ?? 0}</strong>
            <span>transcripts kept (opt-in)</span>
          </div>
          <div>
            <strong>{stats?.photos_processed ?? 0}</strong>
            <span>photos used</span>
          </div>
          <div>
            <strong>{stats?.music_sessions ?? 0}</strong>
            <span>music sessions</span>
          </div>
          <div>
            <strong>{stats?.camera_recordings ?? 0}</strong>
            <span>camera recordings</span>
          </div>
        </div>
        {sessions.length > 0 && (
          <ul className="care-session-list">
            {sessions.slice(0, 6).map((session) => (
              <li key={session.id}>
                <strong>{session.theme}</strong> · {session.staff_name} ·{' '}
                {session.transcript_retained ? 'notes retained' : 'usage stats only'}
                {session.music_title ? ` · ${session.music_title}` : ''}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
