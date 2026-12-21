import { useEffect, useMemo, useRef, useState } from 'react';
import { MemoryDrawer } from '../persona/MemoryDrawer';
import { api } from '../../api';
import { ApprovalCard } from '../../components/ApprovalCard';
import { LiveCallModal } from '../../components/LiveCallModal';
import { ProvenanceChip } from '../../components/ProvenanceChip';
import { JobCapabilityNotice } from '../../shell/JobCapabilityNotice';
import { useCapabilities } from '../../state/CapabilitiesProvider';
import { useConversations } from '../../state/ConversationsProvider';
import { usePersonas } from '../../state/PersonasProvider';
import { useDraft } from '../../state/useDraft';
import { useVoice } from '../../state/VoiceProvider';
import type { Message } from '../../types';
import { Icon } from '../../ui/Icon';
import { Button } from '../../ui/primitives';
import { DuplexPanel } from '../tools/DuplexPanel';
import { InterpreterPanel } from '../tools/InterpreterPanel';
import { NarratedText } from './NarratedText';

const STARTERS = [
  'Tell me a story',
  'Surprise me with a fun fact',
  "Let's brainstorm something fun",
  'How are you today?',
];

export function TalkView() {
  const {
    conversations,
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
  const { activePersona, selectPersona } = usePersonas();
  const { voiceReady } = useCapabilities();
  const { synthesize, defaultVoiceId } = useVoice();

  const [conversationId, setConversationId] = useState<string | null>(null);
  const [draft, setDraft] = useDraft('avatar.talkDraft', '');
  const [error, setError] = useState<string | null>(null);
  const [replyAudioStatus, setReplyAudioStatus] = useState<'idle' | 'preparing' | 'playing'>('idle');
  const [audioMessageId, setAudioMessageId] = useState<string | null>(null);
  const [narrationMessageId, setNarrationMessageId] = useState<string | null>(null);
  const [narrationTime, setNarrationTime] = useState(0);
  const [narrationDuration, setNarrationDuration] = useState(0);
  const [cachedIds, setCachedIds] = useState<string[]>([]);
  const [needsPlayId, setNeedsPlayId] = useState<string | null>(null);
  const audioCacheRef = useRef<Record<string, string>>({});
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [showDuplex, setShowDuplex] = useState(false);
  const [showInterpreter, setShowInterpreter] = useState(false);
  const [liveCallId, setLiveCallId] = useState<string | null>(null);
  const [videoBusy, setVideoBusy] = useState(false);
  const [videoBusyMessageId, setVideoBusyMessageId] = useState<string | null>(null);
  const [videoSeconds, setVideoSeconds] = useState(0);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoMessageId, setVideoMessageId] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    if (!videoBusyMessageId) {
      setVideoSeconds(0);
      return undefined;
    }
    setVideoSeconds(0);
    const timer = window.setInterval(() => setVideoSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [videoBusyMessageId]);

  useEffect(
    () => () => {
      audioRef.current?.pause();
      if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
      Object.values(audioCacheRef.current).forEach((url) => URL.revokeObjectURL(url));
      audioCacheRef.current = {};
    },
    [],
  );

  function clearNarration() {
    setNarrationMessageId(null);
    setNarrationTime(0);
    setNarrationDuration(0);
  }

  function stopAudio() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setReplyAudioStatus('idle');
    clearNarration();
  }

  async function ensureConversation(): Promise<string | null> {
    if (!persona) return null;
    if (conversationId) return conversationId;
    const created = await startConversation(persona.id);
    setConversationId(created.id);
    return created.id;
  }

  async function playReply(text: string, messageId?: string) {
    if (!persona) return;
    stopAudio();
    setNeedsPlayId(null);
    setAudioMessageId(messageId ?? null);
    const cachedUrl = messageId ? audioCacheRef.current[messageId] : undefined;
    const playBlobUrl = async (url: string, cached: boolean) => {
      const audio = new Audio(url);
      audioRef.current = audio;
      setReplyAudioStatus('playing');
      setNarrationMessageId(messageId ?? null);
      setNarrationTime(0);
      setNarrationDuration(0);
      const finish = () => {
        setReplyAudioStatus('idle');
        setAudioMessageId(null);
        if (audioRef.current === audio) {
          audioRef.current = null;
          clearNarration();
        }
        if (!cached) URL.revokeObjectURL(url);
      };
      audio.onloadedmetadata = () => {
        if (audioRef.current === audio && Number.isFinite(audio.duration) && audio.duration > 0) {
          setNarrationDuration(audio.duration);
        }
      };
      audio.ontimeupdate = () => {
        if (audioRef.current !== audio) return;
        setNarrationTime(audio.currentTime);
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setNarrationDuration(audio.duration);
        }
      };
      audio.onended = finish;
      audio.onerror = finish;
      try {
        await audio.play();
      } catch {
        finish();
        if (messageId) setNeedsPlayId(messageId);
      }
    };
    if (cachedUrl) {
      await playBlobUrl(cachedUrl, true);
      return;
    }
    setReplyAudioStatus('preparing');
    try {
      const blob = await synthesize(
        text,
        persona.language && persona.language !== 'auto' ? persona.language : 'en',
        persona.id,
        persona.voice_ready ? 'custom' : persona.voice_id || defaultVoiceId,
      );
      const url = URL.createObjectURL(blob);
      let cached = false;
      if (messageId) {
        audioCacheRef.current[messageId] = url;
        cached = true;
        setCachedIds((previous) => (previous.includes(messageId) ? previous : [...previous, messageId]));
      }
      await playBlobUrl(url, cached);
    } catch {
      setReplyAudioStatus('idle');
      setAudioMessageId(null);
      if (messageId) setNeedsPlayId(messageId);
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
      const response = await sendMessage(targetId, text, false, 'talk');
      if (voiceReady && response.assistant_message?.content) {
        void playReply(response.assistant_message.content, response.assistant_message.id);
      }
    } catch (sendError) {
      setDraft(text);
      setError(sendError instanceof Error ? sendError.message : 'Could not send message.');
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
    setVideoBusyMessageId(message.id);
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
      setError(
        videoError instanceof Error
          ? videoError.message
          : 'Could not make the video — the voice or video helper may be busy. Try again.',
      );
    } finally {
      setVideoBusy(false);
      setVideoBusyMessageId(null);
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
    if (persona) selectPersona(persona.id);
    textareaRef.current?.focus();
  }

  const shownError = error || conversationError;

  return (
    <div className="talk-simple-view">
      <header className="talk-simple-head">
        <div>
          <p className="eyebrow">Talk &amp; Play</p>
          <h1>{persona ? `Chat with ${persona.name}` : 'Talk & Play'}</h1>
        </div>
        <div className="talk-simple-head-actions">
          {persona && voiceReady && (
            <button
              type="button"
              className="ui-button ui-button-secondary ui-button-sm talk-call-button"
              onClick={() => void startLiveCall()}
              disabled={Boolean(liveCallId)}
              title={`Talk live by voice with ${persona.name}`}
            >
              <Icon name="mic" size={15} /> Voice chat
            </button>
          )}
          <button
            type="button"
            className="ui-button ui-button-secondary ui-button-sm"
            onClick={startNewChat}
          >
            <Icon name="plus" size={14} /> New chat
          </button>
        </div>
      </header>

      <JobCapabilityNotice persona={persona} job="talk" />
      {shownError && (
        <p className="form-error" role="alert">
          {shownError}
        </p>
      )}

      <section className="talk-simple-card" aria-label="Talk & Play conversation">
        {persona && (
          <button
            type="button"
            className="talk-simple-persona"
            onClick={() => setMemoryOpen(true)}
            title={`${persona.name} remembers`}
          >
            {persona.photo_url ? (
              <img src={persona.photo_url} alt="" />
            ) : (
              <span className="talk-simple-persona-fallback" aria-hidden="true">
                {persona.name.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span>{persona.name}</span>
          </button>
        )}
        <div
          ref={transcriptRef}
          className={`talk-simple-transcript ${messages.length === 0 ? 'is-empty' : ''}`.trim()}
          role="log"
          aria-live="polite"
          aria-label="Talk & Play transcript"
        >
          {messages.length === 0 ? (
            <div className="talk-empty">
              <p className="talk-empty-title">
                {persona ? `Say hi to ${persona.name}.` : 'Pick a persona to start.'}
              </p>
              <p className="field-hint">Type a message and press Send.</p>
              <div className="talk-suggestions" role="group" aria-label="Conversation starters">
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
            </div>
          ) : (
            messages
              .filter((message) => message.role !== 'system')
              .map((message) => (
                <article key={message.id} className={`message message-${message.role}`}>
                  <div className="message-meta">
                    <span>{message.role === 'assistant' ? persona?.name ?? 'Persona' : 'You'}</span>
                    {message.role === 'assistant' && persona && (
                      <ProvenanceChip persona={persona} label="AI-generated" />
                    )}
                  </div>
                  {message.role === 'assistant' && narrationMessageId === message.id ? (
                    <p className="message-content is-narrating" aria-label="Narrated reply">
                      <NarratedText
                        text={message.content}
                        currentTime={narrationTime}
                        duration={narrationDuration}
                      />
                    </p>
                  ) : (
                    <p className="message-content">{message.content}</p>
                  )}
                  {message.role === 'assistant' && persona && lastAssistant?.id === message.id && (
                    <div className="talk-message-actions">
                      {audioMessageId === message.id && replyAudioStatus !== 'idle' && (
                        <span className="talk-inline-status" role="status">
                          <span className="status-dot is-live" aria-hidden="true" />
                          {replyAudioStatus === 'preparing' ? 'Making voice reply…' : 'Playing reply…'}
                        </span>
                      )}
                      {voiceReady && replyAudioStatus === 'idle' && (
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => void playReply(message.content, message.id)}
                          title="Play this reply in the persona's voice"
                        >
                          {cachedIds.includes(message.id)
                            ? 'Play again'
                            : needsPlayId === message.id
                              ? 'Play reply'
                              : 'Play voice'}
                        </button>
                      )}
                      {videoBusyMessageId === message.id ? (
                        <span className="talk-inline-status" role="status">
                          <span className="status-dot is-live" aria-hidden="true" />
                          Making video… {videoSeconds > 0 ? `${videoSeconds}s` : ''} (up to a minute)
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => void makeVideo(message)}
                          disabled={videoBusy}
                          title={
                            persona.photo_url
                              ? 'Turn this reply into a talking video'
                              : 'Add a photo in Look & voice to render a video'
                          }
                        >
                          {videoMessageId === message.id ? 'Make video again' : 'Turn into video'}
                        </button>
                      )}
                    </div>
                  )}
                  {videoUrl && videoMessageId === message.id && (
                    <div className="talk-simple-video">
                      <video
                        controls
                        autoPlay
                        src={videoUrl}
                        aria-label={`${persona?.name ?? 'Persona'} video reply`}
                      />
                      <span className="field-hint">AI-generated video reply</span>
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
            <ApprovalCard
              action={pendingAction}
              busy={busy}
              onApprove={(args) => {
                if (conversationId) void resolveApproval(conversationId, true, args);
              }}
              onDecline={() => {
                if (conversationId) void resolveApproval(conversationId, false);
              }}
            />
          )}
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
          className="talk-simple-composer"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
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
          <Button type="submit" disabled={busy || !persona || !draft.trim()} title="Send message">
            Send
          </Button>
        </form>
      </section>

      <details
        className="creator-card talk-duplex-card"
        aria-label="Turn-based duplex conversation"
        onToggle={(event) => setShowDuplex(event.currentTarget.open)}
      >
        <summary>
          <strong>Try full-duplex conversation (turn-based fallback)</strong>
        </summary>
        {showDuplex && <DuplexPanel compact />}
      </details>

      <details
        className="creator-card talk-interpreter-card"
        aria-label="Text interpreter"
        onToggle={(event) => setShowInterpreter(event.currentTarget.open)}
      >
        <summary>
          <strong>Translate text (local LLM or script fallback)</strong>
        </summary>
        {showInterpreter && <InterpreterPanel compact />}
      </details>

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
