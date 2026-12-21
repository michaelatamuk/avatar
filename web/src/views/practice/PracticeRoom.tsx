import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { listCoachSessions, scoreCoachConversation } from '../../api/coach';
import { ApprovalCard } from '../../components/ApprovalCard';
import { api } from '../../api';
import { OverflowMenu, type OverflowMenuGroup } from '../../components/OverflowMenu';
import { JobCapabilityNotice } from '../../shell/JobCapabilityNotice';
import { PersonaPicker } from '../../shell/PersonaPicker';
import { personaRoleLabel } from '../../shell/personaRole';
import { StagePresence } from '../../shell/StagePresence';
import { useCapabilities } from '../../state/CapabilitiesProvider';
import { useConversations } from '../../state/ConversationsProvider';
import { usePersonas } from '../../state/PersonasProvider';
import { readRealTalkDefault } from '../../state/studioPreferences';
import { useDraft } from '../../state/useDraft';
import { useVoice } from '../../state/VoiceProvider';
import type { CoachSession, MemoryCandidate } from '../../types';
import { Icon } from '../../ui/Icon';
import { Button } from '../../ui/primitives';
import { useToast } from '../../ui/Toast';
import { MemoryDrawer } from '../persona/MemoryDrawer';
import { SensePanel } from '../tools/SensePanel';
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
  const { showToast } = useToast();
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
  const [realTalk, setRealTalk] = useState(() => readRealTalkDefault());
  const [paused, setPaused] = useState(false);
  const [captions, setCaptions] = useState(true);
  const [scoring, setScoring] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [candidates, setCandidates] = useState<MemoryCandidate[]>([]);
  const [editingCandidateId, setEditingCandidateId] = useState<string | null>(null);
  const [candidateDraft, setCandidateDraft] = useState('');
  const [candidateBusy, setCandidateBusy] = useState(false);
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

  useEffect(() => {
    const targetPersona = personaId || activePersonaId;
    if (!targetPersona || messages.length === 0) return undefined;
    let cancelled = false;
    api
      .memoryCandidates(targetPersona)
      .then((items) => {
        if (!cancelled) setCandidates(items.filter((item) => item.status === 'pending'));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personaId, activePersonaId, messages.length]);

  async function acceptCandidate(candidate: MemoryCandidate, content?: string) {
    if (!persona || candidateBusy) return;
    setCandidateBusy(true);
    try {
      await api.acceptMemoryCandidate(persona.id, candidate.id, content);
      setCandidates((previous) => previous.filter((item) => item.id !== candidate.id));
      setEditingCandidateId(null);
      showToast(`Saved to ${persona.name}'s memory`, 'success');
    } catch (candidateError) {
      setError(
        candidateError instanceof Error ? candidateError.message : 'Could not save that memory.',
      );
    } finally {
      setCandidateBusy(false);
    }
  }

  async function dismissCandidate(candidate: MemoryCandidate) {
    if (!persona || candidateBusy) return;
    setCandidateBusy(true);
    try {
      await api.dismissMemoryCandidate(persona.id, candidate.id);
      setCandidates((previous) => previous.filter((item) => item.id !== candidate.id));
      setEditingCandidateId(null);
    } catch (candidateError) {
      setError(
        candidateError instanceof Error ? candidateError.message : 'Could not dismiss that proposal.',
      );
    } finally {
      setCandidateBusy(false);
    }
  }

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
      setSpeaking(true);
      audio.onended = () => {
        setSpeaking(false);
        URL.revokeObjectURL(url);
      };
      audio.onerror = () => {
        setSpeaking(false);
        URL.revokeObjectURL(url);
      };
      await audio.play().catch(() => {
        setSpeaking(false);
        URL.revokeObjectURL(url);
      });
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
      const response = await sendMessage(id, text, realTalk, 'practice');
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
    <div className="practice-room practice-stage-room">
      <header className="practice-room-header practice-room-topbar">
        <Link to="/practice" className="practice-back-link">
          <span aria-hidden="true">←</span> Practice
        </Link>
        <div className="practice-room-context">
          <p className="stage-kicker">
            <span className="stage-kicker-dot" aria-hidden="true" />
            Rehearsal room
          </p>
          <h1 className="practice-room-title">{scenarioTitle}</h1>
          <span className="practice-room-session">Session {sessionNumber} of 7</span>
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
            <StagePresence
              name={persona.name}
              roleLabel={personaRoleLabel(persona)}
              mode={persona.mode}
              photoUrl={persona.photo_url}
              size="stage"
              state={listening ? 'listening' : busy ? 'thinking' : speaking ? 'speaking' : 'idle'}
              kicker="On stage with you"
            />
          ) : (
            <p className="field-hint">Loading coach…</p>
          )}
          <div className="practice-focus">
            <span className="field-label">
              <Icon name="sparkles" size={14} /> Today’s focus
            </span>
            <ul>
              {(plan?.hardest.length ? plan.hardest : ['Answer clearly', 'One concrete example']).map(
                (item) => (
                  <li key={item}>{item}</li>
                ),
              )}
            </ul>
          </div>
          <Button
            className="practice-end-button"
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
              <span className="practice-room-note">
                {persona.name} keeps her voice and memories across jobs.
              </span>
            )}
          </div>
          <JobCapabilityNotice persona={persona} job="practice" />

          {paused && (
            <p className="calm-note practice-paused-note" role="note">
              Session paused. Resume from the room menu when you are ready.
            </p>
          )}
          {(error || conversationError) && (
            <p className="form-error" role="alert">
              {error || conversationError}
            </p>
          )}

          <div className="practice-transcript-wrap">
            <span className="transcript-spotlight" aria-hidden="true" />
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
              <ApprovalCard
                action={pendingAction}
                busy={busy}
                onApprove={(args) => {
                  if (id) void resolveApproval(id, true, args);
                }}
                onDecline={() => {
                  if (id) void resolveApproval(id, false);
                }}
              />
            )}
            </div>
          </div>

          {userTurns >= 3 && (
            <div className="coach-inline-prompt practice-encore-prompt">
              <p>You’ve had a few turns. Ready to see what worked and what to try next?</p>
              <Button onClick={() => void requestFeedback()} disabled={scoring}>
                {scoring ? 'Scoring…' : 'End & get feedback'}
              </Button>
            </div>
          )}

          {candidates.length > 0 && persona && (
            <section className="practice-memory-proposal" aria-label="Memory proposal">
              <div className="practice-memory-proposal-head">
                <span className="field-label">Memory proposal</span>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setMemoryOpen(true)}
                >
                  Things {persona.name} remembers
                </button>
              </div>
              <p>{candidates[0].content}</p>
              {editingCandidateId === candidates[0].id ? (
                <label className="field">
                  <span className="field-label">Edit before saving</span>
                  <textarea
                    value={candidateDraft}
                    onChange={(event) => setCandidateDraft(event.target.value)}
                    rows={2}
                    maxLength={1000}
                  />
                </label>
              ) : null}
              <div className="persona-action-row">
                {editingCandidateId === candidates[0].id ? (
                  <Button
                    size="sm"
                    disabled={candidateBusy || !candidateDraft.trim()}
                    onClick={() => void acceptCandidate(candidates[0], candidateDraft.trim())}
                  >
                    Save edited memory
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    disabled={candidateBusy}
                    onClick={() => void acceptCandidate(candidates[0])}
                  >
                    Accept
                  </Button>
                )}
                {editingCandidateId !== candidates[0].id && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={candidateBusy}
                    onClick={() => {
                      setEditingCandidateId(candidates[0].id);
                      setCandidateDraft(candidates[0].content);
                    }}
                  >
                    Edit
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={candidateBusy}
                  onClick={() => void dismissCandidate(candidates[0])}
                >
                  No
                </Button>
              </div>
            </section>
          )}

          <form
            className="composer practice-composer"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <div className="practice-composer-field">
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
                className="practice-send-button"
                disabled={busy || paused || !draft.trim()}
                title="Send message"
              >
                Send
              </Button>
            </div>
            <button
              type="button"
              className={`mic-button practice-mic-orb ${listening ? 'is-recording' : ''}`}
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
              <span className="mic-orb-ring" aria-hidden="true" />
              <span className="mic-orb-ring mic-orb-ring-two" aria-hidden="true" />
              <span className="mic-orb-core" aria-hidden="true">
                <Icon name="mic" size={22} />
              </span>
              <span className="mic-orb-label" aria-hidden="true">
                {listening ? 'Listening…' : 'Hold to speak'}
              </span>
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

      <details className="creator-card practice-sense-card" aria-label="Transcript signals">
        <summary>
          <strong>Check transcript signals (basic)</strong>
        </summary>
        <SensePanel compact />
      </details>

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

