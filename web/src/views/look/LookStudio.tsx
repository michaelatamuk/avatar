import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api';
import {
  createLookSession,
  deleteLookSession,
  lookInfo,
  lookSessions,
  type LookInfo,
  type LookSession,
} from '../../api/look';
import { personaRoleLabel } from '../../shell/personaRole';
import { usePersonasOptional } from '../../state/PersonasProvider';
import { useVoice } from '../../state/VoiceProvider';
import { Icon } from '../../ui/Icon';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const SUGGESTED_QUESTIONS = [
  'Describe this photo',
  'What colors stand out?',
  'Read the text',
  'What should I notice?',
];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function sourceLabel(session: LookSession): string {
  if (session.source === 'worker-model') return 'Local vision model';
  if (session.source === 'local-vision') return 'Local vision endpoint';
  return 'Local demo inspector';
}

export function LookStudio() {
  const navigate = useNavigate();
  const personaState = usePersonasOptional();
  const personas = personaState?.personas ?? [];
  const activePersonaId = personaState?.activePersonaId ?? null;
  const { synthesize, voices } = useVoice();

  const [info, setInfo] = useState<LookInfo | null>(null);
  const [sessions, setSessions] = useState<LookSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [question, setQuestion] = useState('');
  const [lookPersonaId, setLookPersonaId] = useState('');
  const [picturePersonaId, setPicturePersonaId] = useState('');
  const [referenceFile, setReferenceFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const personaInitializedRef = useRef(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [makingVideo, setMakingVideo] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([lookInfo(), lookSessions()])
      .then(([infoData, sessionData]) => {
        if (cancelled) return;
        setInfo(infoData);
        setSessions(sessionData.sessions);
        setSelectedId((current) => current ?? sessionData.sessions[0]?.id ?? null);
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

  const photoPersonas = useMemo(
    () => personas.filter((persona) => Boolean(persona.photo_url)),
    [personas],
  );

  useEffect(() => {
    if (personaInitializedRef.current || personas.length === 0) return;
    const preferred = personas.find((persona) => persona.id === activePersonaId) ?? personas[0];
    personaInitializedRef.current = true;
    setLookPersonaId(preferred.id);
    if (preferred.photo_url) setPicturePersonaId(preferred.id);
  }, [activePersonaId, personas]);

  const selected = useMemo(
    () => sessions.find((session) => session.id === selectedId) ?? null,
    [sessions, selectedId],
  );

  const answerPersona = useMemo(() => {
    const targetId = selected?.persona_id || lookPersonaId;
    return personas.find((persona) => persona.id === targetId) ?? null;
  }, [lookPersonaId, personas, selected?.persona_id]);
  const answerPersonaName = selected?.persona_name || answerPersona?.name || '';
  const answerLanguage =
    answerPersona?.language && answerPersona.language !== 'auto' ? answerPersona.language : 'en';
  const answerVoiceId =
    (answerPersona?.voice_id && answerPersona.voice_id !== 'default'
      ? answerPersona.voice_id
      : '') ||
    voices[0]?.id ||
    'default';

  useEffect(() => {
    setAudioUrl(null);
    setActionError(null);
    setStatusMessage(null);
  }, [selected?.id]);

  const hasSource = Boolean(referenceFile || picturePersonaId);

  function handleLookPersonaChange(personaId: string) {
    setLookPersonaId(personaId);
    const chosen = personas.find((persona) => persona.id === personaId);
    setPicturePersonaId(chosen?.photo_url ? chosen.id : '');
  }

  function chooseReference(file: File | null) {
    setError(null);
    if (!file) {
      setReferenceFile(null);
      return;
    }
    if (file.type && !PHOTO_TYPES.includes(file.type)) {
      setError('Choose a JPG, PNG or WebP photo.');
      setReferenceFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError('That photo is larger than 8 MB. Choose a smaller one.');
      setReferenceFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setReferenceFile(file);
  }

  function clearReference() {
    setReferenceFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleAsk(event: React.FormEvent) {
    event.preventDefault();
    const cleaned = question.trim();
    if (asking || !cleaned || !hasSource) return;
    setAsking(true);
    setError(null);
    setActionError(null);
    setStatusMessage(null);
    try {
      const session = await createLookSession({
        question: cleaned,
        personaId: lookPersonaId || undefined,
        picturePersonaId: referenceFile ? undefined : picturePersonaId || undefined,
        image: referenceFile,
      });
      setSessions((previous) => [session, ...previous]);
      setSelectedId(session.id);
      setQuestion('');
      clearReference();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAsking(false);
    }
  }

  async function handleDelete(sessionId: string) {
    setError(null);
    setActionError(null);
    setStatusMessage(null);
    try {
      await deleteLookSession(sessionId);
      const remaining = sessions.filter((session) => session.id !== sessionId);
      setSessions(remaining);
      if (selectedId === sessionId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleListen() {
    if (!selected || speaking) return;
    setSpeaking(true);
    setActionError(null);
    try {
      const blob = await synthesize(
        selected.answer,
        answerLanguage,
        answerPersona?.id,
        answerVoiceId,
      );
      setAudioUrl(URL.createObjectURL(blob));
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setSpeaking(false);
    }
  }

  async function handleVideoReply() {
    if (!selected || makingVideo) return;
    const chosen = answerPersona;
    if (!chosen || !chosen.photo_url) {
      const name = answerPersonaName || 'this persona';
      setActionError(`Add a photo to ${name} in the Casting Room to make a video reply.`);
      return;
    }
    setMakingVideo(true);
    setActionError(null);
    try {
      const job = await api.createPresenterJob({
        persona_id: chosen.id,
        title: `Look: ${selected.question}`.slice(0, 120),
        script: selected.answer,
        language: answerLanguage,
        voice_id: answerVoiceId,
        style: 'neutral',
        aspect: '9:16',
        captions: 'burned',
      });
      navigate(`/present/${encodeURIComponent(job.id)}`);
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setMakingVideo(false);
    }
  }

  return (
    <div className="creator-studio look-studio">
      <header className="studios-view-head">
        <p className="eyebrow">Look · Avatar Apps</p>
        <h1>Let your persona see a picture.</h1>
        <p className="studios-shelf-sub">
          Pick who is looking, show a photo and ask a question. The answer comes from that persona
          — you can hear it in their voice or turn it into a talking video reply with the same
          character. Everything runs locally.
        </p>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="field-hint">Opening Look…</p>}

      <div className="creator-grid imagine-grid">
        <section className="creator-card" aria-label="Look form">
          <p className="eyebrow">Step 1</p>
          <h2>Show a picture and ask</h2>
          <form className="creator-form" onSubmit={(event) => void handleAsk(event)}>
            {personas.length > 0 ? (
              <label className="field">
                <span className="field-label">Who is looking?</span>
                <select
                  value={lookPersonaId}
                  onChange={(event) => handleLookPersonaChange(event.target.value)}
                >
                  {personas.map((persona) => (
                    <option key={persona.id} value={persona.id}>
                      {persona.name} — {personaRoleLabel(persona)}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p className="field-hint">
                No characters yet. <Link to="/personas/new">Create one in the Casting Room</Link>{' '}
                to give the picture a pair of eyes — or ask as a plain helper below.
              </p>
            )}

            {photoPersonas.length > 0 && (
              <label className="field">
                <span className="field-label">Picture to look at</span>
                <select
                  value={referenceFile ? '' : picturePersonaId}
                  disabled={Boolean(referenceFile)}
                  onChange={(event) => setPicturePersonaId(event.target.value)}
                >
                  <option value="">Upload my own photo below</option>
                  {photoPersonas.map((persona) => (
                    <option key={persona.id} value={persona.id}>
                      {persona.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="field">
              <label className="field-label" htmlFor="look-reference">
                Or upload a photo to look at
              </label>
              <input
                id="look-reference"
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => chooseReference(event.target.files?.[0] ?? null)}
              />
              {referenceFile && (
                <span className="field-hint">
                  {referenceFile.name}{' '}
                  <button type="button" className="text-button" onClick={clearReference}>
                    Remove
                  </button>
                </span>
              )}
            </div>

            <label className="field">
              <span className="field-label">What do you want to know about the picture?</span>
              <textarea
                rows={3}
                value={question}
                maxLength={600}
                placeholder="e.g. Describe this photo, or ask about something in it"
                onChange={(event) => setQuestion(event.target.value)}
                required
              />
            </label>

            <div className="look-chips" role="group" aria-label="Suggested questions">
              {SUGGESTED_QUESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className="look-chip"
                  onClick={() => setQuestion(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>

            <p className="creator-note">
              {info?.note ??
                'Look runs only on this machine with a local vision model or the built-in local inspector. No cloud vision service is called.'}
            </p>

            <div className="creator-actions">
              <button type="submit" className="primary-button" disabled={asking || !question.trim() || !hasSource}>
                {asking ? 'Looking closely…' : 'Ask about picture'}
              </button>
              <Link className="text-button" to="/personas/new">
                Open the Casting Room
              </Link>
            </div>
            {!hasSource && (
              <p className="field-hint">Choose a persona photo or upload a photo to look at.</p>
            )}
          </form>
        </section>

        <section className="creator-card creator-result look-result-card" aria-label="Look result">
          <div className="creator-result-head">
            <div>
              <p className="eyebrow">Step 2</p>
              <h2>{answerPersonaName ? `Answer from ${answerPersonaName}` : 'The answer'}</h2>
            </div>
            {selected && <span className="imagine-badge imagine-badge-ai">{selected.label}</span>}
          </div>

          {actionError && (
            <p className="form-error" role="alert">
              {actionError}
            </p>
          )}
          {statusMessage && (
            <p className="settings-saved" role="status">
              {statusMessage}
            </p>
          )}

          {selected ? (
            <>
              <figure className="look-picture">
                <img
                  src={selected.image_url}
                  alt={`Picture being described: ${selected.question}`}
                />
              </figure>
              <div className="look-question">
                <span className="field-label">You asked</span>
                <p>{selected.question}</p>
              </div>
              <p className="creator-summary look-answer">{selected.answer}</p>
              <div className="imagine-badges">
                <span className="imagine-badge">{sourceLabel(selected)}</span>
                {selected.model && selected.source !== 'local-demo' && (
                  <span className="imagine-badge">{selected.model}</span>
                )}
                <span className="imagine-badge">
                  {selected.width}×{selected.height}
                </span>
              </div>
              <p className="creator-note">{selected.note}</p>
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={speaking}
                  onClick={() => void handleListen()}
                >
                  {speaking ? 'Speaking…' : 'Listen to answer'}
                </button>
                <button
                  type="button"
                  className="ui-button"
                  onClick={() => void handleDelete(selected.id)}
                >
                  Delete
                </button>
              </div>
              {audioUrl && (
                <audio className="look-audio" controls src={audioUrl} aria-label="Spoken answer" />
              )}
              {answerPersona?.photo_url ? (
                <div className="imagine-persona-row">
                  <span className="field-hint">
                    Video reply uses {answerPersona.name}&apos;s photo and voice.
                  </span>
                  <button
                    type="button"
                    className="ui-button"
                    disabled={makingVideo}
                    onClick={() => void handleVideoReply()}
                  >
                    {makingVideo ? 'Making…' : `Make a video reply with ${answerPersona.name}`}
                  </button>
                </div>
              ) : answerPersonaName ? (
                <p className="field-hint">
                  Add a photo to {answerPersonaName} in the Casting Room to make a video reply.
                </p>
              ) : null}
            </>
          ) : (
            <div className="imagine-empty">
              <Icon name="eye" size={30} />
              <p>No answer yet. Show a photo, ask a question and press Ask about picture.</p>
            </div>
          )}
        </section>
      </div>

      {sessions.length > 0 && (
        <section className="creator-card look-history-card" aria-label="Look history">
          <div className="creator-result-head">
            <div>
              <p className="eyebrow">History</p>
              <h2>Looked at on this machine</h2>
            </div>
            <span className="field-hint">{sessions.length} saved</span>
          </div>
          <div className="look-history">
            {sessions.map((session) => (
              <button
                key={session.id}
                type="button"
                className={`look-history-item ${
                  session.id === selectedId ? 'is-active' : ''
                }`.trim()}
                onClick={() => setSelectedId(session.id)}
                aria-label={`Open answer: ${session.question}`}
                aria-pressed={session.id === selectedId}
              >
                <img src={session.image_url} alt="" />
                <span>
                  <strong>{session.question}</strong>
                  <small>
                    {session.persona_name ? `${session.persona_name} · ` : ''}
                    {sourceLabel(session)} · {session.width}×{session.height}
                  </small>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
