import { useEffect, useState } from 'react';
import {
  createInterpreterSession,
  interpreterInfo,
  listInterpreterSessions,
  translateInterpreterText,
  type InterpreterInfo,
  type InterpreterLanguage,
  type InterpreterSession,
} from '../../api/interpreter';

const FALLBACK_NOTE =
  'Streaming speech-to-speech translation needs a local streaming translation worker (SeamlessStreaming / quantized Omni); using text translation through the configured non-mock LLM or a deterministic labelled local phrase/echo fallback.';

const FALLBACK_STREAMING_NOTE =
  'Streaming speech-to-speech translation needs a local streaming translation worker (SeamlessStreaming / quantized Omni); no fake streaming audio is produced.';

const FALLBACK_FALLBACK_NOTE =
  'Fallback uses the existing local Dub pipeline (STT + LLM + TTS) with a latency note; text translation uses the configured non-mock LLM, or a deterministic labelled local phrase/echo fallback when no non-mock LLM is available.';

const DEFAULT_LANGUAGES: InterpreterLanguage[] = [
  { code: 'en', title: 'English' },
  { code: 'es', title: 'Spanish' },
  { code: 'fr', title: 'French' },
  { code: 'de', title: 'German' },
  { code: 'it', title: 'Italian' },
  { code: 'pt', title: 'Portuguese' },
  { code: 'ru', title: 'Russian' },
  { code: 'zh', title: 'Chinese' },
  { code: 'ja', title: 'Japanese' },
  { code: 'ko', title: 'Korean' },
];

interface PanelTurn {
  id: string;
  text: string;
  translation: string;
  providerLabel: string;
  fallback: boolean;
  note?: string;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function turnsFromSession(session: InterpreterSession | undefined): PanelTurn[] {
  return (session?.turns ?? []).map((turn) => ({
    id: turn.id,
    text: turn.text,
    translation: turn.translation,
    providerLabel: turn.provider_label ?? turn.label ?? 'Translation',
    fallback: Boolean(turn.fallback),
    note: turn.note,
  }));
}

export function InterpreterPanel({ compact = false }: { compact?: boolean }) {
  const [info, setInfo] = useState<InterpreterInfo | null>(null);
  const [sessions, setSessions] = useState<InterpreterSession[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sourceLanguage, setSourceLanguage] = useState('en');
  const [targetLanguage, setTargetLanguage] = useState('es');
  const [title, setTitle] = useState('');
  const [turns, setTurns] = useState<PanelTurn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [lastNote, setLastNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([interpreterInfo(), listInterpreterSessions()])
      .then(([infoData, sessionData]) => {
        if (cancelled) return;
        setInfo(infoData);
        const loaded = sessionData.sessions ?? [];
        setSessions(loaded);
        if (loaded[0]) {
          setSelectedId(loaded[0].id);
          setTurns(turnsFromSession(loaded[0]));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const languageOptions = info?.languages?.length ? info.languages : DEFAULT_LANGUAGES;
  const selectedSession = sessions.find((item) => item.id === selectedId) ?? null;
  const activeSource = selectedSession?.source_language ?? sourceLanguage;
  const activeTarget = selectedSession?.target_language ?? targetLanguage;

  function selectSession(sessionId: string) {
    setSelectedId(sessionId || null);
    setLastNote(null);
    const match = sessions.find((item) => item.id === sessionId);
    setTurns(turnsFromSession(match));
  }

  async function handleStartSession() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await createInterpreterSession({
        source_language: sourceLanguage,
        target_language: targetLanguage,
        title: title.trim(),
      });
      setSessions((current) => [created, ...current.filter((item) => item.id !== created.id)]);
      setSelectedId(created.id);
      setTurns([]);
      setLastNote(null);
      setTitle('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleTranslate(event: React.FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    try {
      let activeSession: InterpreterSession;
      if (selectedSession) {
        activeSession = selectedSession;
      } else {
        activeSession = await createInterpreterSession({
          source_language: sourceLanguage,
          target_language: targetLanguage,
          title: title.trim(),
        });
        setSessions((current) => [
          activeSession,
          ...current.filter((item) => item.id !== activeSession.id),
        ]);
        setSelectedId(activeSession.id);
      }
      const result = await translateInterpreterText(activeSession.id, text);
      setTurns((current) => [
        ...current,
        {
          id: result.turn_id,
          text: result.text,
          translation: result.translation,
          providerLabel: result.provider_label,
          fallback: result.fallback,
          note: result.note,
        },
      ]);
      const activeId = activeSession.id;
      setSessions((current) =>
        current.map((item) =>
          item.id === activeId
            ? { ...item, turn_count: result.turn_count, updated_at: result.created_at }
            : item,
        ),
      );
      setLastNote(result.note);
      setDraft('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  const note = info?.note ?? FALLBACK_NOTE;
  const streamingNote = info?.streaming_note ?? FALLBACK_STREAMING_NOTE;
  const fallbackNote = info?.fallback_note ?? FALLBACK_FALLBACK_NOTE;
  const streamingAdvertised = Boolean(info?.streaming_worker_available);

  return (
    <section
      className={`creator-card interpreter-panel${compact ? ' is-compact' : ''}`}
      aria-label="Interpreter"
    >
      <p className="eyebrow">Wave 3 - Interpreter</p>
      <h2>Translate text in a bilingual session</h2>
      <p className="field-hint" role="status">
        <span className="imagine-badge">
          {streamingAdvertised ? 'Streaming worker advertised' : 'Text translation fallback'}
        </span>{' '}
        {note}
      </p>
      <p className="field-hint">{streamingNote}</p>
      <p className="field-hint">{fallbackNote}</p>

      <div className="creator-form">
        <label className="field">
          <span className="field-label">Session title</span>
          <input
            aria-label="Interpreter session title"
            value={title}
            maxLength={120}
            placeholder="Optional session title"
            disabled={busy}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <div className="creator-form-row">
          <label className="field">
            <span className="field-label">Source language</span>
            <select
              aria-label="Source language"
              value={sourceLanguage}
              disabled={busy}
              onChange={(event) => setSourceLanguage(event.target.value)}
            >
              {languageOptions.map((language) => (
                <option key={language.code} value={language.code}>
                  {language.title}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Target language</span>
            <select
              aria-label="Target language"
              value={targetLanguage}
              disabled={busy}
              onChange={(event) => setTargetLanguage(event.target.value)}
            >
              {languageOptions.map((language) => (
                <option key={language.code} value={language.code}>
                  {language.title}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="creator-actions">
          <button
            type="button"
            className="secondary-button"
            disabled={busy}
            onClick={() => void handleStartSession()}
          >
            {busy ? 'Working...' : 'Start interpreter session'}
          </button>
        </div>
      </div>

      <label className="field">
        <span className="field-label">Interpreter session</span>
        <select
          aria-label="Interpreter session"
          value={selectedId ?? ''}
          disabled={busy || sessions.length === 0}
          onChange={(event) => selectSession(event.target.value)}
        >
          {sessions.length === 0 && <option value="">No sessions yet</option>}
          {sessions.map((session) => (
            <option key={session.id} value={session.id}>
              {session.title || `${session.source_language} to ${session.target_language}`} ({session.turn_count ?? 0})
            </option>
          ))}
        </select>
      </label>

      <form className="creator-form" onSubmit={(event) => void handleTranslate(event)}>
        <label className="field">
          <span className="field-label">Text to translate</span>
          <textarea
            aria-label="Text to translate"
            value={draft}
            rows={3}
            maxLength={4000}
            placeholder="Type a phrase to translate..."
            disabled={busy}
            onChange={(event) => setDraft(event.target.value)}
          />
        </label>
        <div className="creator-actions">
          <button type="submit" className="primary-button" disabled={busy || !draft.trim()}>
            {busy ? 'Translating...' : 'Translate text'}
          </button>
        </div>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {turns.length > 0 && (
        <div className="scan-result" aria-label="Interpreter transcript">
          <ol className="duplex-turns">
            {turns.map((turn) => (
              <li key={turn.id}>
                <p>
                  <strong>Source ({activeSource}):</strong> {turn.text}
                </p>
                <p>
                  <strong>Translation ({activeTarget}):</strong> {turn.translation}{' '}
                  <span className={`imagine-badge${turn.fallback ? ' is-warn' : ''}`.trim()}>
                    {turn.providerLabel}
                  </span>
                </p>
              </li>
            ))}
          </ol>
        </div>
      )}
      {lastNote && <p className="creator-note">{lastNote}</p>}
    </section>
  );
}
