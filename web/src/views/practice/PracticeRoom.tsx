import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { listCoachSessions, scoreCoachConversation } from '../../api/coach';
import { OverflowMenu, type OverflowMenuGroup } from '../../components/OverflowMenu';
import { PersonaPicker } from '../../shell/PersonaPicker';
import { personaRoleLabel } from '../../shell/personaRole';
import { useCapabilities } from '../../state/CapabilitiesProvider';
import { useConversations } from '../../state/ConversationsProvider';
import { usePersonas } from '../../state/PersonasProvider';
import { useDraft } from '../../state/useDraft';
import { useVoice } from '../../state/VoiceProvider';
import type { CoachSession } from '../../types';
import { Avatar, Button } from '../../ui/primitives';
import { MemoryDrawer } from '../persona/MemoryDrawer';
import {
  loadPracticePlan,
  markPlanSessionDone,
  type PracticePlan,
} from './practicePlan';

interface RoomLocationState {
  plan?: PracticePlan;
  session?: CoachSession;
  starterDraft?: string;
}

export function PracticeRoom() {
  const { id = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const roomState = (location.state ?? {}) as RoomLocationState;
  const {
    openConversation,
    messages,
    sendMessage,
    busy,
    pendingAction,
    resolveApproval,
    error: conversationError,
  } = useConversations();
  const { personas, activePersonaId, selectPersona } = usePersonas();
  const { voiceStatus, voiceReady } = useCapabilities();
  const canRecord = Boolean(voiceStatus?.available && voiceStatus.stt);
  const { voiceEnabled, toggleVoice, transcribe, synthesize, defaultVoiceId } = useVoice();

  const [session, setSession] = useState<CoachSession | null>(roomState.session ?? null);
  const [sessions, setSessions] = useState<CoachSession[]>([]);
  const [personaId, setPersonaId] = useState<string>(roomState.session?.persona_id ?? '');
  const [plan, setPlan] = useState<PracticePlan | null>(roomState.plan ?? loadPracticePlan());
  const [draft, setDraft] = useDraft(`avatar.practiceDraft.${id}`, '');
  const [error, setError] = useState<string | null>(null);
  const [realTalk, setRealTalk] = useState(false);
  const [paused, setPaused] = useState(false);
  const [captions, setCaptions] = useState(true);
  const [scoring, setScoring] = useState(false);
  const [listening, setListening] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    if (roomState.starterDraft) setDraft(roomState.starterDraft);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomState.starterDraft]);

  useEffect(() => {
    let cancelled = false;
    openConversation(id).catch((loadError: unknown) => {
      if (!cancelled) {
        setError(loadError instanceof Error ? loadError.message : 'Could not open this session.');
      }
    });
    listCoachSessions()
      .then((items) => {
        if (cancelled) return;
        setSessions(items);
        const found = items.find((item) => item.conversation_id === id) ?? null;
        if (found) {
          setSession(found);
          setPersonaId(found.persona_id);
          selectPersona(found.persona_id);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    },
    [],
  );

  const safePersonaId = personaId || activePersonaId || '';
  const persona = personas.find((item) => item.id === safePersonaId) ?? null;
  const userTurns = useMemo(
    () => messages.filter((message) => message.role === 'user').length,
    [messages],
  );
  const sessionNumber = useMemo(() => {
    if (!session) return plan?.completedSessionIds.length ? plan.completedSessionIds.length + 1 : 1;
    const same = sessions
      .filter(
        (item) =>
          item.persona_id === session.persona_id && item.scenario.id === session.scenario.id,
      )
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    return Math.min(7, Math.max(1, same.findIndex((item) => item.id === session.id) + 1));
  }, [session, sessions, plan]);
  const scenarioTitle = session?.scenario.title ?? plan?.label ?? 'Practice session';

  const roomMenuGroups: OverflowMenuGroup[] = [
    {
      id: 'practice-room',
      label: 'Room',
      items: [
        {
          id: 'real-talk',
          label: realTalk ? 'Turn Real talk off' : 'Turn Real talk on',
          onSelect: () => setRealTalk((value) => !value),
        },
        {
          id: 'pause',
          label: paused ? 'Resume session' : 'Pause session',
          onSelect: () => setPaused((value) => !value),
        },
        {
          id: 'end',
          label: 'End & get feedback',
          onSelect: () => void requestFeedback(),
        },
      ],
    },
  ];

  async function playReply(text: string) {
    if (!persona) return;
    try {
      const blob = await synthesize(
        text,
        persona.language && persona.language !== 'auto' ? persona.language : 'en',
        persona.id,
        persona.voice_ready ? 'custom' : persona.voice_id || defaultVoiceId,
      );
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play().catch(() => URL.revokeObjectURL(url));
    } catch {
      // VoiceProvider already records the voice-helper error; text replies stay readable.
    }
  }

  async function submit() {
    const text = draft.trim();
    if (!text || busy || paused) return;
    setError(null);
    setDraft('');
    try {
      const response = await sendMessage(id, text, realTalk);
      if (voiceEnabled && voiceReady && response.assistant_message?.content) {
        void playReply(response.assistant_message.content);
      }
    } catch (sendError) {
      setDraft(text);
      setError(sendError instanceof Error ? sendError.message : 'Could not send message.');
    }
  }

  async function requestFeedback() {
    if (scoring || !id) return;
    setScoring(true);
    setError(null);
    try {
      const scorecard = await scoreCoachConversation(id);
      if (plan) {
        const next = markPlanSessionDone(plan, id);
        setPlan(next);
      }
      navigate(`/practice/s/${id}/review`, { state: { scorecard } });
    } catch (scoreError) {
      setError(scoreError instanceof Error ? scoreError.message : 'Could not get feedback.');
    } finally {
      setScoring(false);
    }
  }

  async function startListening() {
    if (!canRecord || listening || paused) return;
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        if (blob.size === 0) return;
        void transcribe(blob)
          .then((result) => {
            setDraft((previous) => (previous.trim() ? `${previous.trim()} ${result.text}` : result.text));
            textareaRef.current?.focus();
          })
          .catch((transcribeError: unknown) => {
            setError(
              transcribeError instanceof Error ? transcribeError.message : 'Speech recognition failed.',
            );
          });
      };
      recorderRef.current = recorder;
      recorder.start();
      setListening(true);
    } catch {
      setError('Microphone access was not granted. You can type instead.');
    }
  }

  function stopListening() {
    if (!listening) return;
    setListening(false);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  }

  return (
    <div className="practice-room">
      <header className="practice-room-header">
        <Link to="/practice" className="text-button">← Practice</Link>
        <div className="practice-room-context">
          <strong>{scenarioTitle}</strong>
          <span className="note-meta">Session {sessionNumber} of 7</span>
        </div>
        <div className="practice-room-tools">
          {persona && (
            <Button size="sm" variant="ghost" onClick={() => setMemoryOpen(true)}>
              {persona.name} remembers
            </Button>
          )}
          <OverflowMenu label="Room options" groups={roomMenuGroups} />
        </div>
      </header>

      <div className="practice-room-body">
        <aside className="practice-presence" aria-label={`${persona?.name ?? 'Coach'} presence`}>
          {persona ? (
            <>
              <Avatar name={persona.name} src={persona.photo_url} size={120} />
              <h2>{persona.name}</h2>
              <p className="field-hint">{personaRoleLabel(persona)}</p>
            </>
          ) : (
            <p className="field-hint">Loading coach…</p>
          )}
          <div className="practice-focus">
            <span className="field-label">Today’s focus</span>
            <ul>
              {(plan?.hardest.length ? plan.hardest : ['Answer clearly', 'One concrete example']).map(
                (item) => (
                  <li key={item}>{item}</li>
                ),
              )}
            </ul>
          </div>
          <Button
            variant={userTurns >= 3 ? 'primary' : 'secondary'}
            onClick={() => void requestFeedback()}
            disabled={scoring}
          >
            {scoring ? 'Scoring…' : 'End & get feedback'}
          </Button>
        </aside>

        <section className="practice-conversation" aria-label="Practice conversation">
          <div className="practice-room-picker">
            <PersonaPicker
              personas={personas}
              activePersonaId={safePersonaId}
              onSelect={(nextId) => {
                setPersonaId(nextId);
                selectPersona(nextId);
              }}
              disabled={busy}
            />
            {persona && (
              <span className="note-meta">
                {persona.name} keeps her voice and memories across jobs.
              </span>
            )}
          </div>

          {paused && (
            <p className="calm-note" role="note">
              Session paused. Resume from the room menu when you are ready.
            </p>
          )}
          {(error || conversationError) && (
            <p className="form-error" role="alert">
              {error || conversationError}
            </p>
          )}

          <div className="practice-transcript" role="log" aria-live="polite" aria-label="Practice transcript">
            {messages.length === 0 ? (
              <p className="field-hint">
                {persona?.name ?? 'Your coach'} will start the scenario. Type or hold to speak when
                you are ready.
              </p>
            ) : (
              messages
                .filter((message) => message.role !== 'system')
                .map((message) => (
                  <article key={message.id} className={`message message-${message.role}`}>
                    <div className="message-meta">
                      <span>{message.role === 'assistant' ? persona?.name ?? 'Coach' : 'You'}</span>
                    </div>
                    <p className="message-content">
                      {captions || message.role !== 'assistant'
                        ? message.content
                        : 'Captions are off — turn them on to read the reply.'}
                    </p>
                  </article>
                ))
            )}
            {busy && (
              <div className="thinking-row" aria-label="Thinking">
                <span />
                <span />
                <span />
              </div>
            )}
            {pendingAction && (
              <div className="approval-card" role="group" aria-label="Approval required">
                <p className="approval-title">Approval required · {pendingAction.tool_name}</p>
                <p className="approval-summary">{pendingAction.summary}</p>
                <div className="approval-actions">
                  <Button size="sm" onClick={() => void resolveApproval(id, true)} disabled={busy}>
                    Approve
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void resolveApproval(id, false)} disabled={busy}>
                    Decline
                  </Button>
                </div>
                <p className="approval-note">
                  Decisions only happen on this screen - never by voice or automatically.
                </p>
              </div>
            )}
          </div>

          {userTurns >= 3 && (
            <div className="coach-inline-prompt">
              <p>You’ve had a few turns. Ready to see what worked and what to try next?</p>
              <Button onClick={() => void requestFeedback()} disabled={scoring}>
                {scoring ? 'Scoring…' : 'End & get feedback'}
              </Button>
            </div>
          )}

          <form
            className="composer practice-composer"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <label className="sr-only" htmlFor="practice-composer-input">
              Message {persona?.name ?? 'coach'}
            </label>
            <textarea
              id="practice-composer-input"
              ref={textareaRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  void submit();
                }
              }}
              placeholder={paused ? 'Session paused' : `Message ${persona?.name ?? 'coach'}…`}
              rows={1}
              maxLength={8000}
              disabled={busy || paused}
            />
            <Button
              type="submit"
              disabled={busy || paused || !draft.trim()}
              title="Send message"
            >
              Send
            </Button>
            <button
              type="button"
              className={`mic-button ${listening ? 'is-recording' : ''}`}
              aria-label="Hold to speak"
              aria-pressed={listening}
              title={canRecord ? 'Hold to speak, release to transcribe' : 'Voice input is unavailable'}
              disabled={!canRecord || busy || paused}
              onPointerDown={(event) => {
                event.preventDefault();
                void startListening();
              }}
              onPointerUp={(event) => {
                event.preventDefault();
                stopListening();
              }}
              onPointerLeave={() => stopListening()}
              onPointerCancel={() => stopListening()}
              onKeyDown={(event) => {
                if (event.key === ' ' || event.key === 'Enter') {
                  event.preventDefault();
                  void startListening();
                }
              }}
              onKeyUp={(event) => {
                if (event.key === ' ' || event.key === 'Enter') {
                  event.preventDefault();
                  stopListening();
                }
              }}
            >
              {listening ? 'Listening…' : 'Hold to speak'}
            </button>
          </form>
          <div className="practice-room-toggles">
            <button
              type="button"
              className="text-button"
              onClick={() => textareaRef.current?.focus()}
              disabled={paused}
            >
              Type instead
            </button>
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={captions}
                onChange={(event) => setCaptions(event.target.checked)}
              />
              <span>Captions</span>
            </label>
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={voiceEnabled}
                onChange={() => toggleVoice()}
                disabled={!voiceReady}
                title={voiceReady ? undefined : 'Add the voice helper to hear replies aloud.'}
              />
              <span>Audio replies{voiceReady ? '' : ' (voice helper offline)'}</span>
            </label>
          </div>
        </section>
      </div>

      {persona && (
        <MemoryDrawer
          open={memoryOpen}
          onClose={() => setMemoryOpen(false)}
          personaId={persona.id}
          personaName={persona.name}
        />
      )}
    </div>
  );
}

