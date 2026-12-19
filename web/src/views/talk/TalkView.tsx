import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import { LiveCallModal } from '../../components/LiveCallModal';
import { PersonaPicker } from '../../shell/PersonaPicker';
import { personaRoleLabel } from '../../shell/personaRole';
import { StagePresence } from '../../shell/StagePresence';
import { useCapabilities } from '../../state/CapabilitiesProvider';
import { useConversations } from '../../state/ConversationsProvider';
import { usePersonas } from '../../state/PersonasProvider';
import { useDraft } from '../../state/useDraft';
import { useVoice } from '../../state/VoiceProvider';
import type { Message } from '../../types';
import { Icon } from '../../ui/Icon';
import { Button } from '../../ui/primitives';
import { useToast } from '../../ui/Toast';
import { MemoryDrawer } from '../persona/MemoryDrawer';

const STARTERS = [
  'Tell me a story',
  'Surprise me with a fun fact',
  "Let's brainstorm something fun",
  'How are you today?',
];

export function TalkView() {
  const {
    conversations,
    activeConversationId,
    messages,
    pendingAction,
    busy,
    error: conversationError,
    openConversation,
    startConversation,
    sendMessage,
    resolveApproval,
    resetConversation,
  } = useConversations();
  const { personas, activePersona, selectPersona } = usePersonas();
  const { voiceStatus, voiceReady } = useCapabilities();
  const { voiceEnabled, toggleVoice, synthesize, transcribe, defaultVoiceId } = useVoice();
  const { showToast } = useToast();
  const canRecord = Boolean(voiceStatus?.available && voiceStatus.stt);

  const [conversationId, setConversationId] = useState<string | null>(null);
  const [draft, setDraft] = useDraft('avatar.talkDraft', '');
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [liveCallId, setLiveCallId] = useState<string | null>(null);
  const [videoBusy, setVideoBusy] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoMessageId, setVideoMessageId] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoUrlRef = useRef<string | null>(null);

  const persona = activePersona;

  const personaConversations = useMemo(
    () =>
      conversations
        .filter((conversation) => conversation.persona_id === persona?.id)
        .slice()
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    [conversations, persona?.id],
  );

  const lastAssistant = useMemo(
    () => [...messages].reverse().find((message) => message.role === 'assistant') ?? null,
    [messages],
  );

  function clearVideo() {
    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
      videoUrlRef.current = null;
    }
    setVideoUrl(null);
    setVideoMessageId(null);
  }

  useEffect(() => {
    if (!persona) {
      resetConversation();
      setConversationId(null);
      return;
    }
    if (
      conversationId &&
      personaConversations.some((conversation) => conversation.id === conversationId)
    ) {
      return;
    }
    const latest = personaConversations[0];
    if (latest) {
      setConversationId(latest.id);
      void openConversation(latest.id).catch((loadError: unknown) => {
        setError(loadError instanceof Error ? loadError.message : 'Could not open this chat.');
      });
    } else {
      setConversationId(null);
      resetConversation();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persona?.id, personaConversations.length]);

  useEffect(() => {
    const node = transcriptRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages.length, busy, videoUrl, pendingAction]);

  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      audioRef.current?.pause();
      if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
    },
    [],
  );

  function stopAudio() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setSpeaking(false);
  }

  async function ensureConversation(): Promise<string | null> {
    if (!persona) return null;
    if (conversationId) return conversationId;
    const created = await startConversation(persona.id);
    setConversationId(created.id);
    return created.id;
  }

  async function playReply(text: string) {
    if (!persona) return;
    stopAudio();
    try {
      const blob = await synthesize(
        text,
        persona.language && persona.language !== 'auto' ? persona.language : 'en',
        persona.id,
        persona.voice_ready ? 'custom' : persona.voice_id || defaultVoiceId,
      );
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;
      setSpeaking(true);
      const finish = () => {
        setSpeaking(false);
        if (audioRef.current === audio) audioRef.current = null;
        URL.revokeObjectURL(url);
      };
      audio.onended = finish;
      audio.onerror = finish;
      await audio.play().catch(finish);
    } catch {
      // VoiceProvider reports the helper status; text replies stay readable.
    }
  }

  async function submit(textOverride?: string) {
    const text = (textOverride ?? draft).trim();
    if (!text || busy || !persona) return;
    setError(null);
    setDraft('');
    try {
      const targetId = await ensureConversation();
      if (!targetId) return;
      const response = await sendMessage(targetId, text);
      if (voiceEnabled && voiceReady && response.assistant_message?.content) {
        void playReply(response.assistant_message.content);
      }
    } catch (sendError) {
      setDraft(text);
      setError(sendError instanceof Error ? sendError.message : 'Could not send message.');
    }
  }

  async function remember(message: Message) {
    if (!conversationId || !persona) return;
    try {
      await api.rememberMessage(conversationId, message.id);
      showToast(`Saved to ${persona.name}'s memory`, 'success');
    } catch (rememberError) {
      setError(
        rememberError instanceof Error ? rememberError.message : 'Could not save that memory.',
      );
    }
  }

  async function makeVideo(message: Message) {
    if (!persona || videoBusy) return;
    if (!persona.photo_url) {
      setError(`Add a photo to ${persona.name} in Look & voice to render video replies.`);
      return;
    }
    stopAudio();
    clearVideo();
    setVideoBusy(true);
    setError(null);
    try {
      const blob = await api.renderVideo(
        persona.id,
        message.content,
        persona.language && persona.language !== 'auto' ? persona.language : 'en',
        persona.voice_ready ? undefined : persona.voice_id || defaultVoiceId,
        { emotion: message.emotion, intensity: message.intensity },
      );
      const url = URL.createObjectURL(blob);
      videoUrlRef.current = url;
      setVideoUrl(url);
      setVideoMessageId(message.id);
    } catch (videoError) {
      setError(videoError instanceof Error ? videoError.message : 'Could not render the video reply.');
    } finally {
      setVideoBusy(false);
    }
  }

  async function startLiveCall() {
    if (!persona || liveCallId) return;
    setError(null);
    try {
      const targetId = await ensureConversation();
      if (targetId) setLiveCallId(targetId);
    } catch (callError) {
      setError(callError instanceof Error ? callError.message : 'Could not start the call.');
    }
  }

  function startNewChat() {
    stopAudio();
    clearVideo();
    setError(null);
    setConversationId(null);
    resetConversation();
    textareaRef.current?.focus();
  }

  async function startListening() {
    if (!canRecord || listening) return;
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
              transcribeError instanceof Error
                ? transcribeError.message
                : 'Speech recognition failed.',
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

  const shownError = error || conversationError;

  return (
    <div className="practice-room practice-stage-room talk-view">
      <header className="practice-room-header practice-room-topbar">
        <div className="practice-room-context">
          <p className="stage-kicker">
            <span className="stage-kicker-dot" aria-hidden="true" />
            Talk &amp; Play
            <span className="stage-kicker-muted">the lounge</span>
          </p>
          <h1 className="practice-room-title">
            {persona ? `${persona.name} is on stage` : 'Talk & Play'}
          </h1>
          <span className="practice-room-session">
            {persona
              ? `${personaRoleLabel(persona)} · same face, voice and memories everywhere`
              : 'Choose a persona to light up the stage'}
          </span>
        </div>
        <div className="practice-room-tools">
          {persona && (
            <Button size="sm" variant="ghost" onClick={() => setMemoryOpen(true)}>
              {persona.name} remembers
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={startNewChat}>
            <Icon name="plus" size={14} /> New chat
          </Button>
        </div>
      </header>

      <div className="practice-room-body">
        <aside
          className="practice-presence talk-presence"
          aria-label={`${persona?.name ?? 'Your persona'} on stage`}
        >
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
            <p className="field-hint">Loading your persona…</p>
          )}
          {videoUrl && (
            <div className="talk-video-reply">
              <video
                controls
                autoPlay
                src={videoUrl}
                aria-label={`${persona?.name ?? 'Persona'} video reply`}
              />
              <span className="field-hint">AI-generated video reply</span>
            </div>
          )}
          <div className="talk-lounge-actions">
            <Button
              className="talk-live-button"
              variant="primary"
              onClick={() => void startLiveCall()}
              disabled={!persona || !voiceReady || Boolean(liveCallId)}
              title={voiceReady ? undefined : 'Add the voice helper for live calls'}
            >
              <Icon name="mic" size={16} />
              {liveCallId ? 'Live call open' : 'Start a live call'}
            </Button>
            {persona && (
              <Link className="text-button talk-look-link" to={`/personas/${persona.id}/look`}>
                Change look &amp; voice
              </Link>
            )}
          </div>
        </aside>

        <section className="practice-conversation talk-conversation" aria-label="Talk & Play conversation">
          <div className="practice-room-picker">
            <PersonaPicker
              personas={personas}
              activePersonaId={persona?.id ?? ''}
              onSelect={(nextId) => {
                setConversationId(null);
                selectPersona(nextId);
              }}
              disabled={busy}
            />
            {personaConversations.length > 0 && (
              <div className="talk-thread-bar" aria-label="Recent chats">
                {personaConversations.slice(0, 4).map((conversation) => (
                  <button
                    key={conversation.id}
                    type="button"
                    className={`talk-thread-chip ${
                      conversation.id === (conversationId ?? activeConversationId) ? 'is-active' : ''
                    }`.trim()}
                    onClick={() => {
                      setConversationId(conversation.id);
                      clearVideo();
                      void openConversation(conversation.id).catch((loadError: unknown) => {
                        setError(
                          loadError instanceof Error ? loadError.message : 'Could not open this chat.',
                        );
                      });
                    }}
                  >
                    {conversation.title || 'Chat'}
                  </button>
                ))}
              </div>
            )}
          </div>

          {shownError && (
            <p className="form-error" role="alert">
              {shownError}
            </p>
          )}

          <div className="practice-transcript-wrap">
            <span className="transcript-spotlight" aria-hidden="true" />
            <div
              ref={transcriptRef}
              className="practice-transcript"
              role="log"
              aria-live="polite"
              aria-label="Talk & Play transcript"
            >
              {messages.length === 0 ? (
                <div className="talk-empty">
                  <p className="talk-empty-title">
                    {persona ? `Say hi to ${persona.name}.` : 'Pick a persona to start playing.'}
                  </p>
                  <p className="field-hint">
                    Chat by text or voice, start a live call, or ask for a video reply. Type or
                    hold to speak.
                  </p>
                  <div className="talk-suggestions" role="group" aria-label="Conversation starters">
                    {STARTERS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        className="talk-suggestion"
                        onClick={() => {
                          setDraft(prompt);
                          textareaRef.current?.focus();
                        }}
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages
                  .filter((message) => message.role !== 'system')
                  .map((message) => (
                    <article key={message.id} className={`message message-${message.role}`}>
                      <div className="message-meta">
                        <span>{message.role === 'assistant' ? persona?.name ?? 'Persona' : 'You'}</span>
                      </div>
                      <p className="message-content">{message.content}</p>
                      {message.role === 'assistant' && persona && (
                        <div className="talk-message-actions">
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => void playReply(message.content)}
                            disabled={!voiceReady}
                            title={voiceReady ? undefined : 'Add the voice helper to hear replies'}
                          >
                            {speaking ? 'Speaking…' : 'Hear it'}
                          </button>
                          {lastAssistant?.id === message.id && (
                            <button
                              type="button"
                              className="text-button"
                              onClick={() => void makeVideo(message)}
                              disabled={videoBusy}
                              title={
                                persona.photo_url
                                  ? undefined
                                  : 'Add a photo in Look & voice to render a video reply'
                              }
                            >
                              {videoBusy
                                ? 'Rendering video…'
                                : videoMessageId === message.id
                                  ? 'Video reply ready'
                                  : 'Make a video reply'}
                            </button>
                          )}
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => void remember(message)}
                          >
                            Remember
                          </button>
                        </div>
                      )}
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
                    <Button
                      size="sm"
                      onClick={() => conversationId && void resolveApproval(conversationId, true)}
                      disabled={busy}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => conversationId && void resolveApproval(conversationId, false)}
                      disabled={busy}
                    >
                      Decline
                    </Button>
                  </div>
                  <p className="approval-note">
                    Decisions happen on this screen, with your click.
                  </p>
                </div>
              )}
            </div>
          </div>

          {messages.length > 0 && (
            <div className="talk-suggestions talk-suggestions-inline" role="group" aria-label="Conversation starters">
              {STARTERS.slice(0, 3).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="talk-suggestion"
                  onClick={() => {
                    setDraft(prompt);
                    textareaRef.current?.focus();
                  }}
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          <form
            className="composer practice-composer"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <div className="practice-composer-field">
              <label className="sr-only" htmlFor="talk-composer-input">
                Message {persona?.name ?? 'your persona'}
              </label>
              <textarea
                id="talk-composer-input"
                ref={textareaRef}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    void submit();
                  }
                }}
                placeholder={`Message ${persona?.name ?? 'your persona'}…`}
                rows={1}
                maxLength={8000}
                disabled={busy || !persona}
              />
              <Button
                type="submit"
                className="practice-send-button"
                disabled={busy || !persona || !draft.trim()}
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
              disabled={!canRecord || busy || !persona}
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
              disabled={!persona}
            >
              Type instead
            </button>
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
            <span className="field-hint talk-toggle-note">
              Same face, voice and memory as Practice, Present and Ask.
            </span>
          </div>
        </section>
      </div>

      {persona && memoryOpen && (
        <MemoryDrawer
          open={memoryOpen}
          onClose={() => setMemoryOpen(false)}
          personaId={persona.id}
          personaName={persona.name}
        />
      )}
      {persona && liveCallId && (
        <LiveCallModal
          persona={persona}
          conversationId={liveCallId}
          onClose={() => setLiveCallId(null)}
          onTurnSaved={() => {
            void openConversation(liveCallId).catch(() => undefined);
          }}
        />
      )}
    </div>
  );
}
