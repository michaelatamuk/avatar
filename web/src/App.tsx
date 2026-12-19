import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import { ApiError, api } from './api';
import { AnalyticsModal } from './components/AnalyticsModal';
import { AuditModal } from './components/AuditModal';
import { CallPreflightModal } from './components/CallPreflightModal';
import { CompanionFace } from './components/CompanionFace';
import { AuthScreen } from './components/AuthScreen';
import { DemoBanner } from './components/DemoBanner';
import { EmptyConversation } from './components/EmptyConversation';
import { CastSheet, RecentsSheet } from './components/MobileSheets';
import { OverflowMenu, type OverflowMenuGroup } from './components/OverflowMenu';
import { WelcomePanel, type WelcomePath } from './components/WelcomePanel';
import { Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { NotFound } from './components/NotFound';
import { providerStatusLabel, providerStatusTitle } from './providerLabel';
import { ROUTES } from './routes';
import { AppShell } from './shell/AppShell';
import { personaDisplayName, personaRoleLabel } from './shell/personaRole';
import { AppProviders } from './state/AppProviders';
import { useConversations } from './state/ConversationsProvider';
import { usePersonas } from './state/PersonasProvider';
import { ViewBoundary } from './ui/ErrorBoundary';
import { Modal } from './ui/Modal';
import { ModelDestinationDialog } from './components/ModelDestinationDialog';
import { CreatePersonaView } from './views/persona/CreatePersonaView';
import { PersonaView } from './views/persona/PersonaView';
import { HomeView } from './views/home/HomeView';
import { PresentHome } from './views/present/PresentHome';
import { PresentStudio } from './views/present/PresentStudio';
import { ClipResult } from './views/present/ClipResult';
import { AskView } from './views/ask/AskView';
import { LibraryView } from './views/library/LibraryView';
import { SettingsLayout } from './views/settings/SettingsLayout';
import { LabsLayout } from './views/labs/LabsLayout';
import { PracticeHome } from './views/practice/PracticeHome';
import { PracticeRoom } from './views/practice/PracticeRoom';
import { ReviewView } from './views/practice/ReviewView';
import { ChannelsModal } from './components/ChannelsModal';
import { CoachFeedbackModal } from './components/CoachFeedbackModal';
import { CoachInlineFeedback } from './components/CoachInlineFeedback';
import {
  buildCoachClipScript,
  buildCoachFeedbackMessage,
} from './coachFeedback';
import { EmbedPage } from './components/EmbedPage';
import { PrivacyModal } from './components/PrivacyModal';
import { TasksModal } from './components/TasksModal';
import { LiveCallModal } from './components/LiveCallModal';
import { ProvenanceModal } from './components/ProvenanceModal';
import { ShareDialog } from './components/ShareDialog';
import { SharePage } from './components/SharePage';
import { VerifyPage } from './components/VerifyPage';
import { ExportDialog } from './components/ExportDialog';
import { WellbeingModal } from './components/WellbeingModal';
import { formatTime, initials, speechLanguage, splitSpeech } from './format';
import type {
  AuthStatus,
  BackgroundTask,
  CoachScenario,
  CoachScorecard,
  CoachSession,
  Conversation,
  Message,
  Meta,
  ModeName,
  Persona,
  PendingAction,
  SafetyCard,
  SavedNote,
  VoiceOption,
  VoiceStatus,
  WellbeingStatus,
} from './types';
import { Icon } from './ui/Icon';

function breakCopy(language: string): { message: string; breakLabel: string; continueLabel: string } {
  const code = language.trim().toLowerCase().slice(0, 2);
  if (code === 'ru') {
    return {
      message:
        'Мы общаемся уже 2 часа. Я ИИ — сделай паузу и возвращайся, когда захочешь. Ничего не потеряно.',
      breakLabel: 'Сделать перерыв',
      continueLabel: 'Продолжить',
    };
  }
  if (code === 'zh') {
    return {
      message: '我们已经聊了 2 个小时。我是 AI——休息一下，随时回来，什么都不会丢失。',
      breakLabel: '休息一下',
      continueLabel: '继续聊',
    };
  }
  return {
    message: "We've talked for 2 hours. I'm an AI — stretch, and come back whenever. Nothing is lost.",
    breakLabel: 'Take a break',
    continueLabel: 'Keep going',
  };
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const FALLBACK_MODES: Meta['modes'] = [
  {
    id: 'companion',
    label: 'Just talk',
    description: 'Casual conversation, support, and a companion that remembers what matters.',
  },
  {
    id: 'coach',
    label: 'Practice & feedback',
    description: 'Rehearse a language, interview or hard conversation and get specific feedback.',
  },
  {
    id: 'assistant',
    label: 'Get a task done',
    description: 'Plan, explain or draft with a focused assistant; tools with your approval later.',
  },
  {
    id: 'presenter',
    label: 'Speak or present',
    description: 'Turn a brief into a polished spoken script or talking-head video.',
  },
];

const SUGGESTIONS_BY_MODE: Record<ModeName, string[]> = {
  companion: [
    'Help me think something through.',
    'I want to talk about my day.',
    "Let's check in — how am I doing?",
  ],
  coach: [
    'Rehearse a job interview with me.',
    'Help me prepare for a hard conversation.',
    "Let's practise a language together.",
  ],
  assistant: [
    'Help me plan my week.',
    'Summarise my notes into next steps.',
    'Draft a reply to a message for me.',
  ],
  presenter: [
    'Draft a course intro script.',
    'Turn my notes into a short talk.',
    'Write a weekly update script.',
  ],
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function NotesModal({ onClose }: { onClose: () => void }) {
  const [notes, setNotes] = useState<SavedNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .notes()
      .then((items) => {
        if (!cancelled) setNotes(items);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) setError(errorMessage(loadError));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  async function deleteNote(noteId: string) {
    setDeletingId(noteId);
    setError(null);
    try {
      await api.deleteNote(noteId);
      setNotes((previous) => previous.filter((note) => note.id !== noteId));
    } catch (deleteError) {
      setError(errorMessage(deleteError));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <Modal titleId="notes-modal-title" className="notes-modal" onClose={onClose}>
        <div className="modal-head">
          <div>
            <p className="eyebrow">Assistant tools</p>
            <h2 id="notes-modal-title">Saved notes</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <Icon name="close" size={18} />
          </button>
        </div>
        <p className="field-hint">
          Notes the assistant saved after you approved the action. Each note stays on this machine
          and can be deleted here at any time.
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {loading ? (
          <p className="field-hint">Loading notes…</p>
        ) : notes.length === 0 ? (
          <p className="field-hint">
            No saved notes yet. Ask the assistant persona to save a note and approve the action.
          </p>
        ) : (
          <ul className="notes-list">
            {notes.map((note) => (
              <li key={note.id} className="note-item">
                <div className="note-copy">
                  <p className="note-content">{note.content}</p>
                  <span className="note-meta">
                    {formatTime(note.created_at)} · {note.id}
                  </span>
                </div>
                <button
                  type="button"
                  className="icon-button note-delete"
                  onClick={() => void deleteNote(note.id)}
                  disabled={deletingId === note.id}
                  aria-label={`Delete note: ${note.content.slice(0, 60)}`}
                >
                  <Icon name="close" size={18} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={onClose}>
            Close
          </button>
        </div>
    </Modal>
  );
}

function ShareRoute() {
  const { token = '' } = useParams();
  return <SharePage token={decodeURIComponent(token)} />;
}

function EmbedRoute() {
  const { token = '' } = useParams();
  return <EmbedPage token={decodeURIComponent(token)} />;
}

function NewShellLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { personas, activePersonaId, selectPersona } = usePersonas();
  const { conversations, openConversation } = useConversations();
  const [calm, setCalm] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    }
  }, [location.pathname]);

  return (
    <div className={calm ? 'calm-mode' : undefined} data-calm={calm ? 'true' : undefined}>
      <AppShell
        personas={personas}
        activePersonaId={activePersonaId}
        onSelectPersona={(personaId) => {
          selectPersona(personaId);
          navigate(`/personas/${personaId}`);
        }}
        conversations={conversations}
        onOpenConversation={(conversationId) => {
          void openConversation(conversationId);
          navigate('/chat');
        }}
        onCreate={(outcome) => {
          if (outcome === 'clip') navigate('/present/new');
          else if (outcome === 'practice') navigate('/practice');
          else if (outcome === 'ask') navigate('/ask');
          else navigate('/personas/new');
        }}
        onToggleCalm={() => setCalm((value) => !value)}
      >
        <ViewBoundary>
          <Outlet />
        </ViewBoundary>
      </AppShell>
    </div>
  );
}

const LEGACY_STUDIO_ROUTES = [
  '/chat',
  '/studios',
  '/studios/:studioId?',
];

export default function App() {
  return (
    <Routes>
      <Route path={ROUTES.verify} element={<VerifyPage />} />
      <Route path="/share/:token" element={<ShareRoute />} />
      <Route path="/embed/:token" element={<EmbedRoute />} />
      <Route path={ROUTES.legacyStudio} element={<Navigate to={ROUTES.home} replace />} />
      <Route element={<AppProviders><NewShellLayout /></AppProviders>}>
        <Route path="/" element={<HomeView />} />
        <Route path="/welcome" element={<HomeView />} />
        <Route path="/login" element={<HomeView />} />
        <Route path="/register" element={<HomeView />} />
        <Route path="/personas/new" element={<CreatePersonaView />} />
        <Route path="/personas/:id/:tab?" element={<PersonaView />} />
        <Route path="/practice" element={<PracticeHome />} />
        <Route path="/practice/s/:id" element={<PracticeRoom />} />
        <Route path="/practice/s/:id/review" element={<ReviewView />} />
        <Route path="/present" element={<PresentHome />} />
        <Route path="/present/new" element={<PresentStudio />} />
        <Route path="/present/:clipId" element={<ClipResult />} />
        <Route path="/ask" element={<AskView />} />
        <Route path="/ask/t/:threadId" element={<AskView />} />
        <Route path="/library" element={<LibraryView />} />
        <Route path="/settings" element={<SettingsLayout />} />
        <Route path="/settings/:section" element={<SettingsLayout />} />
        <Route path="/labs" element={<LabsLayout />} />
      </Route>
      {LEGACY_STUDIO_ROUTES.map((pattern) => (
        <Route key={pattern} path={pattern} element={<Studio />} />
      ))}
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

function Studio() {
  const navigate = useNavigate();
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [authEpoch, setAuthEpoch] = useState(0);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [calmMode, setCalmMode] = useState(() => {
    try {
      return window.localStorage.getItem('avatar.calm') === '1';
    } catch {
      return false;
    }
  });
  const [meta, setMeta] = useState<Meta | null>(null);
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activePersonaId, setActivePersonaId] = useState<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [synthesizing, setSynthesizing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [notesOpen, setNotesOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);
  const [channelsOpen, setChannelsOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [tasksOpen, setTasksOpen] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [wellbeing, setWellbeing] = useState<WellbeingStatus | null>(null);
  const [wellbeingOpen, setWellbeingOpen] = useState(false);
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [welcomeDone, setWelcomeDone] = useState(() => {
    try {
      return window.localStorage.getItem('avatar.welcome.v1.done') === '1';
    } catch {
      return false;
    }
  });
  const [focusedScenarioId, setFocusedScenarioId] = useState<string | null>(null);
  const [recentsOpen, setRecentsOpen] = useState(false);
  const [castOpen, setCastOpen] = useState(false);
  const [modelDialogOpen, setModelDialogOpen] = useState(false);
  const [notifications, setNotifications] = useState<BackgroundTask[]>([]);
  const [likenessNotice, setLikenessNotice] = useState<string | null>(null);
  const [provenanceOpen, setProvenanceOpen] = useState(false);
  const [coachScenarios, setCoachScenarios] = useState<CoachScenario[]>([]);
  const [coachSessions, setCoachSessions] = useState<CoachSession[]>([]);
  const [coachScorecard, setCoachScorecard] = useState<CoachScorecard | null>(null);
  const [coachFeedbackBusy, setCoachFeedbackBusy] = useState(false);
  const [coachFeedbackError, setCoachFeedbackError] = useState<string | null>(null);
  const [liveOpen, setLiveOpen] = useState(false);
  const [preflightOpen, setPreflightOpen] = useState(false);
  const [approvalDraft, setApprovalDraft] = useState('');
  const [rememberedIds, setRememberedIds] = useState<Set<string>>(new Set());
  const [safetyCard, setSafetyCard] = useState<SafetyCard | null>(null);
  const [realTalk, setRealTalk] = useState(false);
  const [breakReminder, setBreakReminder] = useState(false);
  const [breakTimerKey, setBreakTimerKey] = useState(0);
  const [lookFile, setLookFile] = useState<File | null>(null);
  const [lookPreview, setLookPreview] = useState<string | null>(null);
  const [lookPrompt, setLookPrompt] = useState('What is in this image?');
  const [lookConsent, setLookConsent] = useState(false);
  const [lookBusy, setLookBusy] = useState(false);
  const [lookError, setLookError] = useState<string | null>(null);
  const lookInputRef = useRef<HTMLInputElement>(null);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus | null>(null);
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [defaultVoiceId, setDefaultVoiceId] = useState('default');
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoBusy, setVideoBusy] = useState(false);
  const [videoFading, setVideoFading] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [approving, setApproving] = useState(false);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const speechRunRef = useRef(0);
  const unlockAudioRef = useRef<HTMLAudioElement | null>(null);
  const videoUrlRef = useRef<string | null>(null);
  const videoFadeTimerRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const modes = meta?.modes ?? FALLBACK_MODES;
  const activePersona = useMemo(
    () => personas.find((persona) => persona.id === activePersonaId) ?? null,
    [personas, activePersonaId],
  );
  const voiceReady = Boolean(voiceStatus?.available && voiceStatus.tts);
  const canRecord = Boolean(voiceStatus?.available && voiceStatus.stt);
  const lipsyncReady = Boolean(voiceStatus?.available && voiceStatus.lipsync);
  const effectiveVoiceId = activePersona?.voice_ready
    ? 'custom'
    : activePersona?.voice_id || defaultVoiceId || voices[0]?.id || 'default';
  const statusLabel = thinking
    ? 'Thinking…'
    : videoBusy
      ? 'Rendering video…'
      : synthesizing
        ? 'Synthesizing voice…'
        : speaking
          ? 'Speaking…'
          : pendingAction
            ? 'Awaiting approval'
            : transcribing
            ? 'Transcribing…'
            : recording
              ? 'Recording…'
              : 'Ready';
  const modelStatusLabel = providerStatusLabel(meta?.provider);
  const modelStatusTitle = providerStatusTitle(meta?.provider);
  const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);
  const studioBadgeLabel = isLocalHost ? 'Local studio' : 'Self-hosted demo';
  const studioBadgeTitle = isLocalHost
    ? 'Avatar runs on this machine; your data stays here.'
    : 'Demo runs on our self-hosted Avatar server. Data stays on that server; text replies use the configured LLM API.';
  const presenceCaption = videoBusy
    ? 'Rendering a lip-synced video reply on the GPU worker…'
    : videoUrl
      ? 'Playing the lip-synced reply — it returns to the photo when finished.'
      : voiceReady
        ? lipsyncReady
          ? 'Text, spoken replies and lip-sync video replies are ready.'
          : 'Text and spoken replies are ready. Lip-sync video is not set up yet.'
        : voiceStatus?.configured && !voiceStatus.available
          ? 'Voice helper is configured but not reachable — text replies still work.'
          : 'Text replies are ready. Add the voice helper when you want to hear your persona speak.';
  const activeMode = useMemo(
    () => modes.find((item) => item.id === activePersona?.mode),
    [modes, activePersona],
  );
  const activeCoachSession = useMemo(
    () =>
      activePersona?.mode === 'coach' && activeConversationId
        ? coachSessions.find((session) => session.conversation_id === activeConversationId) ?? null
        : null,
    [activePersona, activeConversationId, coachSessions],
  );
  const coachSessionNumber = useMemo(() => {
    if (!activeCoachSession || !activePersona) return 1;
    const sameScenario = coachSessions
      .filter(
        (session) =>
          session.persona_id === activePersona.id &&
          session.scenario.id === activeCoachSession.scenario.id,
      )
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    const index = sameScenario.findIndex((session) => session.id === activeCoachSession.id);
    return index >= 0 ? index + 1 : 1;
  }, [activeCoachSession, activePersona, coachSessions]);
  const userTurnCount = useMemo(
    () => messages.filter((message) => message.role === 'user').length,
    [messages],
  );
  const displayedCoachScorecard = coachScorecard ?? activeCoachSession?.scorecard ?? null;
  const lastAssistant = useMemo(
    () => [...messages].reverse().find((message) => message.role === 'assistant') ?? null,
    [messages],
  );
  const presenceDelivery = useMemo(
    () => ({
      emotion: lastAssistant?.emotion || 'neutral',
      intensity: lastAssistant?.intensity ?? 0.5,
      gesture: lastAssistant?.gesture || 'none',
    }),
    [lastAssistant],
  );
  const showWelcome = !welcomeDone && messages.length === 0 && !thinking;
  const personaConversations = useMemo(
    () =>
      conversations
        .filter((conversation) => conversation.persona_id === activePersonaId)
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    [conversations, activePersonaId],
  );

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const status = await api.authStatus();
        if (cancelled) return;
        setAuth(status);
        if (!status.authenticated) {
          setLoading(false);
          return;
        }
        const [
          metaResult,
          personasResult,
          conversationsResult,
          voiceResult,
          voicesResult,
          coachResult,
          coachSessionsResult,
        ] = await Promise.all([
          api.meta(),
          api.personas(),
          api.conversations(),
          api.voiceStatus().catch(() => null),
          api.voices().catch(() => null),
          api.coachScenarios().catch(() => []),
          api.coachSessions().catch(() => []),
        ]);
        if (cancelled) return;
        setMeta(metaResult);
        setPersonas(personasResult);
        setConversations(conversationsResult);
        setVoiceStatus(voiceResult);
        setCoachScenarios(coachResult);
        setCoachSessions(coachSessionsResult);
        setPendingAction(null);
        if (voicesResult) {
          setVoices(voicesResult.voices);
          setDefaultVoiceId(voicesResult.default_voice || 'default');
        }
        const first = personasResult[0];
        if (first) {
          setActivePersonaId(first.id);
          const latest = conversationsResult.find(
            (conversation) => conversation.persona_id === first.id,
          );
          if (latest) {
            setActiveConversationId(latest.id);
            const detail = await api.conversation(latest.id);
            if (!cancelled) setMessages(detail.messages);
          }
        }
      } catch (loadError) {
        if (cancelled) return;
        if (loadError instanceof ApiError && loadError.status === 401) {
          setAuth({
            auth_mode: 'accounts',
            authenticated: false,
            user: null,
            registration_open: false,
          });
        } else {
          setError(errorMessage(loadError));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
      if (videoUrlRef.current) {
        URL.revokeObjectURL(videoUrlRef.current);
        videoUrlRef.current = null;
      }
      speechRunRef.current += 1;
      if (videoFadeTimerRef.current !== null) {
        window.clearTimeout(videoFadeTimerRef.current);
        videoFadeTimerRef.current = null;
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, [authEpoch]);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onInstall);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onInstall);
    };
  }, []);

  useEffect(() => {
    if (!pendingAction) {
      setApprovalDraft('');
      return;
    }
    const initial = pendingAction.arguments?.note;
    setApprovalDraft(typeof initial === 'string' ? initial : '');
  }, [pendingAction]);

  useEffect(() => {
    try {
      window.localStorage.setItem('avatar.calm', calmMode ? '1' : '0');
    } catch {
      // Private browsing or storage disabled: calm mode simply won't persist across reloads.
    }
  }, [calmMode]);

  useEffect(() => {
    setSafetyCard(null);
  }, [activeConversationId, activePersonaId]);

  useEffect(() => {
    if (auth && auth.authenticated === false) {
      setNotifications([]);
      return;
    }
    let cancelled = false;
    const poll = () => {
      api
        .taskNotifications()
        .then((items) => {
          if (!cancelled) setNotifications(items);
        })
        .catch(() => undefined);
    };
    void poll();
    const timer = window.setInterval(poll, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [auth, authEpoch]);

  function refreshNotifications() {
    api
      .taskNotifications()
      .then(setNotifications)
      .catch(() => undefined);
  }

  async function dismissNotification(taskId: string) {
    try {
      await api.acknowledgeTask(taskId);
      setNotifications((previous) => previous.filter((task) => task.id !== taskId));
    } catch (dismissError) {
      setError(errorMessage(dismissError));
    }
  }

  useEffect(() => {
    return () => {
      if (lookPreview) URL.revokeObjectURL(lookPreview);
    };
  }, [lookPreview]);

  useEffect(() => {
    const mode = activePersona?.mode;
    setBreakReminder(false);
    setRealTalk(false);
    if (!activePersona || (mode !== 'companion' && mode !== 'coach')) return;
    if (wellbeing?.quiet_hours_active) return;
    const timer = window.setTimeout(() => setBreakReminder(true), 2 * 60 * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [activePersonaId, activePersona?.mode, breakTimerKey, wellbeing?.quiet_hours_active]);

  useEffect(() => {
    if (auth === null) return;
    if (auth.auth_mode === 'accounts' && !auth.authenticated) return;
    api
      .wellbeing()
      .then(setWellbeing)
      .catch(() => undefined);
  }, [auth, authEpoch]);

  useEffect(() => {
    if (auth?.authenticated === false) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      setSessionSeconds((value) => value + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [auth]);

  const wellbeingLimitReached = Boolean(
    wellbeing &&
      wellbeing.daily_minutes > 0 &&
      sessionSeconds >= wellbeing.daily_minutes * 60,
  );

  function clearVideo() {
    if (videoFadeTimerRef.current !== null) {
      window.clearTimeout(videoFadeTimerRef.current);
      videoFadeTimerRef.current = null;
    }
    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
      videoUrlRef.current = null;
    }
    setVideoFading(false);
    setVideoUrl(null);
  }

  function finishVideoPlayback() {
    setSpeaking(false);
    setVideoFading(true);
    if (videoFadeTimerRef.current !== null) window.clearTimeout(videoFadeTimerRef.current);
    videoFadeTimerRef.current = window.setTimeout(() => {
      videoFadeTimerRef.current = null;
      clearVideo();
    }, 360);
  }

  async function changeVoice(voiceId: string) {
    if (!activePersona || activePersona.voice_ready || activePersona.voice_id === voiceId) return;
    stopSpeech();
    try {
      const updated = await api.updatePersona(activePersona.id, { voice_id: voiceId });
      setPersonas((previous) =>
        previous.map((persona) => (persona.id === updated.id ? updated : persona)),
      );
    } catch (updateError) {
      setError(errorMessage(updateError));
    }
  }

  async function makeVideo(message: Message) {
    if (!activePersona || !activePersona.photo_url || videoBusy) return;
    stopSpeech();
    clearVideo();
    setVideoBusy(true);
    setError(null);
    try {
      const blob = await api.renderVideo(
        activePersona.id,
        message.content,
        speechLanguage(message.content, activePersona.language),
        effectiveVoiceId === 'custom' ? undefined : effectiveVoiceId,
        { emotion: message.emotion, intensity: message.intensity },
      );
      const url = URL.createObjectURL(blob);
      videoUrlRef.current = url;
      setVideoFading(false);
      setVideoUrl(url);
    } catch (videoError) {
      setError(errorMessage(videoError));
    } finally {
      setVideoBusy(false);
    }
  }

  function unlockAudio(): HTMLAudioElement | null {
    try {
      let audio = unlockAudioRef.current;
      if (!audio) {
        audio = new Audio();
        unlockAudioRef.current = audio;
      }
      audio.setAttribute('playsinline', '');
      audio.preload = 'auto';
      audio.src =
        'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA=';
      const started = audio.play();
      if (started && typeof started.catch === 'function') started.catch(() => undefined);
      return audio;
    } catch {
      return null;
    }
  }

  function playMessage(message: Message) {
    if (!activePersona) return;
    const unlocked = unlockAudio();
    void speak(message.content, activePersona, message, { force: true, audio: unlocked });
  }

  function stopSpeech() {
    speechRunRef.current += 1;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.onplaying = null;
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setSynthesizing(false);
    setSpeaking(false);
  }

  async function speak(
    text: string,
    persona: Persona,
    delivery?: { emotion?: string; intensity?: number; pause_ms?: number },
    options?: { force?: boolean; audio?: HTMLAudioElement | null },
  ) {
    if ((!voiceEnabled && !options?.force) || !voiceStatus?.available || !voiceStatus.tts) return;
    stopSpeech();
    const run = speechRunRef.current;
    const chunks = splitSpeech(text);
    if (chunks.length === 0) return;
    const pauseMs = Math.min(3000, Math.max(0, delivery?.pause_ms ?? 0));
    if (pauseMs > 0) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, pauseMs));
      if (speechRunRef.current !== run) return;
    }
    const language = speechLanguage(text, persona.language);
    const voiceForPersona = persona.voice_ready
      ? undefined
      : persona.voice_id || defaultVoiceId || undefined;
    const voiceDelivery = {
      emotion: delivery?.emotion ?? 'neutral',
      intensity: delivery?.intensity ?? 0.5,
    };
    setSynthesizing(true);
    let pendingBlob: Promise<Blob> | null = null;
    try {
      for (let index = 0; index < chunks.length; index += 1) {
        const blob = await (pendingBlob ??
          api.synthesize(chunks[index], language, persona.id, voiceForPersona, voiceDelivery));
        pendingBlob = null;
        if (speechRunRef.current !== run) return;
        setSynthesizing(false);
        if (index + 1 < chunks.length) {
          const prefetch = api.synthesize(
            chunks[index + 1],
            language,
            persona.id,
            voiceForPersona,
            voiceDelivery,
          );
          prefetch.catch(() => undefined);
          pendingBlob = prefetch;
        }
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        const shared = index === 0 ? options?.audio ?? unlockAudioRef.current : null;
        const audio = shared ?? new Audio();
        unlockAudioRef.current = audio;
        audio.src = url;
        audioRef.current = audio;
        await new Promise<void>((resolve, reject) => {
          let settled = false;
          const finish = (playbackError?: unknown) => {
            if (settled) return;
            settled = true;
            if (audioUrlRef.current === url) {
              URL.revokeObjectURL(url);
              audioUrlRef.current = null;
            }
            if (audioRef.current === audio) audioRef.current = null;
            setSpeaking(false);
            if (playbackError) reject(playbackError);
            else resolve();
          };
          audio.onplaying = () => setSpeaking(true);
          audio.onended = () => finish();
          audio.onerror = () => finish(new Error('Audio playback failed'));
          audio.play().catch((playbackError: unknown) => finish(playbackError));
        });
        if (speechRunRef.current !== run) return;
        if (index + 1 < chunks.length) setSynthesizing(true);
      }
    } catch (speechError) {
      if (speechRunRef.current === run) {
        const message = speechError instanceof Error ? speechError.message : '';
        setError(
          /not allowed|interact|gesture|autoplay/i.test(message)
            ? 'Tap ▶ Play reply to hear this answer aloud on your device.'
            : errorMessage(speechError),
        );
      }
    } finally {
      if (speechRunRef.current === run) {
        setSynthesizing(false);
        setSpeaking(false);
      }
    }
  }

  async function finishRecording() {
    setRecording(false);
    const stream = streamRef.current;
    streamRef.current = null;
    stream?.getTracks().forEach((track) => track.stop());
    const chunks = chunksRef.current;
    chunksRef.current = [];
    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (chunks.length === 0) return;
    const mime = recorder?.mimeType || chunks[0].type || 'audio/webm';
    const blob = new Blob(chunks, { type: mime });
    const extension = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
    setTranscribing(true);
    try {
      const result = await api.transcribe(blob, `speech.${extension}`);
      const text = result.text.trim();
      if (text) {
        setDraft((previous) => (previous.trim() ? `${previous.trim()} ${text}` : text));
        textareaRef.current?.focus();
      }
    } catch (transcribeError) {
      setError(errorMessage(transcribeError));
    } finally {
      setTranscribing(false);
    }
  }

  async function toggleRecording() {
    if (recording) {
      mediaRecorderRef.current?.stop();
      return;
    }
    if (!voiceStatus?.available || !voiceStatus.stt || transcribing || busy) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Voice recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const preferred = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(
        (type) => MediaRecorder.isTypeSupported(type),
      );
      const recorder = preferred
        ? new MediaRecorder(stream, { mimeType: preferred })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        void finishRecording();
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setError(null);
    } catch {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setError('Microphone access was not granted.');
    }
  }

  useEffect(() => {
    const node = transcriptRef.current;
    if (node) node.scrollTo({ top: node.scrollHeight, behavior: 'smooth' });
  }, [messages, thinking]);

  async function resolveApproval(approved: boolean, args?: Record<string, unknown>) {
    if (!activeConversationId || !pendingAction || !activePersona || approving) return;
    stopSpeech();
    setApproving(true);
    setError(null);
    try {
      const result = await api.approveAction(activeConversationId, approved, args);
      setMessages((previous) => [...previous, result.assistant_message]);
      setConversations((previous) => [
        result.conversation,
        ...previous.filter((item) => item.id !== result.conversation.id),
      ]);
      setPendingAction(result.pending_action ?? null);
      setApproving(false);
      refreshNotifications();
      if (result.assistant_message.content) {
        void speak(result.assistant_message.content, activePersona, result.assistant_message);
      }
    } catch (approvalError) {
      setApproving(false);
      setError(errorMessage(approvalError));
    }
  }

  async function selectPersona(personaId: string) {
    if (personaId === activePersonaId || busy) return;
    stopSpeech();
    clearVideo();
    setPendingAction(null);
    setActivePersonaId(personaId);
    setCoachScorecard(null);
    setCoachFeedbackError(null);
    setError(null);
    const latest = conversations
      .filter((conversation) => conversation.persona_id === personaId)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
    if (latest) {
      setActiveConversationId(latest.id);
      try {
        const detail = await api.conversation(latest.id);
        setMessages(detail.messages);
      } catch (loadError) {
        setError(errorMessage(loadError));
        setMessages([]);
      }
    } else {
      setActiveConversationId(null);
      setMessages([]);
    }
  }

  async function openConversation(conversation: Conversation) {
    if (busy) return;
    stopSpeech();
    clearVideo();
    setPendingAction(null);
    setCoachScorecard(null);
    setCoachFeedbackError(null);
    setError(null);
    if (conversation.persona_id !== activePersonaId) {
      setActivePersonaId(conversation.persona_id);
    }
    setActiveConversationId(conversation.id);
    try {
      const detail = await api.conversation(conversation.id);
      setMessages(detail.messages);
    } catch (loadError) {
      setError(errorMessage(loadError));
    }
  }

  function startNewConversation() {
    if (busy) return;
    stopSpeech();
    clearVideo();
    setPendingAction(null);
    setActiveConversationId(null);
    setMessages([]);
    setCoachScorecard(null);
    setCoachFeedbackError(null);
    setError(null);
    setDraft('');
    textareaRef.current?.focus();
  }

  function handlePersonaUpdated(persona: Persona) {
    setPersonas((previous) =>
      previous.map((item) => (item.id === persona.id ? persona : item)),
    );
    if (persona.likeness_warning) {
      setLikenessNotice(persona.likeness_warning);
    }
  }

  function markWelcomeDone() {
    setWelcomeDone(true);
    try {
      window.localStorage.setItem('avatar.welcome.v1.done', '1');
    } catch {
      // localStorage may be unavailable in private/embedded contexts
    }
  }

  async function chooseWelcomePath(path: WelcomePath) {
    markWelcomeDone();
    if (path === 'practice') {
      const coach = personas.find((persona) => persona.mode === 'coach');
      if (coach && coach.id !== activePersonaId) await selectPersona(coach.id);
      const scenario =
        coachScenarios.find((item) => /interview/i.test(`${item.id} ${item.title}`)) ??
        coachScenarios[0] ??
        null;
      setFocusedScenarioId(scenario?.id ?? null);
      return;
    }
    if (path === 'present') {
      const presenter = personas.find((persona) => persona.mode === 'presenter');
      if (presenter && presenter.id !== activePersonaId) await selectPersona(presenter.id);
      navigate('/present/new?template=course-intro');
      return;
    }
    if (path === 'ask') {
      const assistant = personas.find((persona) => persona.mode === 'assistant');
      if (assistant && assistant.id !== activePersonaId) await selectPersona(assistant.id);
      stopSpeech();
      navigate('/ask');
      return;
    }
    const companion = personas.find((persona) => persona.mode === 'companion');
    if (companion && companion.id !== activePersonaId) await selectPersona(companion.id);
  }

  async function removeConversation(conversation: Conversation) {
    if (busy) return;
    try {
      await api.deleteConversation(conversation.id);
      setConversations((previous) => previous.filter((item) => item.id !== conversation.id));
      if (activeConversationId === conversation.id) {
        stopSpeech();
        clearVideo();
        setPendingAction(null);
        setActiveConversationId(null);
        setMessages([]);
      }
    } catch (deleteError) {
      setError(errorMessage(deleteError));
    }
  }

  async function sendMessage(textOverride?: string) {
    const text = (textOverride ?? draft).trim();
    if (!text || busy || !activePersona) return;
    unlockAudio();
    stopSpeech();
    clearVideo();
    setBusy(true);
    setThinking(true);
    setError(null);
    if (!textOverride) setDraft('');

    try {
      let conversationId = activeConversationId;
      if (!conversationId) {
        const created = await api.createConversation(activePersona.id);
        conversationId = created.id;
        setActiveConversationId(created.id);
        setConversations((previous) => [created, ...previous]);
      }
      const response = await api.sendMessage(
        conversationId,
        text,
        realTalk && (activePersona.mode === 'companion' || activePersona.mode === 'coach'),
      );
      setMessages((previous) => [
        ...previous,
        response.user_message,
        response.assistant_message,
      ]);
      setConversations((previous) => [
        response.conversation,
        ...previous.filter((item) => item.id !== response.conversation.id),
      ]);
      setPendingAction(response.pending_action ?? null);
      setSafetyCard(response.safety ?? null);
      setThinking(false);
      if (!response.pending_action) {
        void speak(response.assistant_message.content, activePersona, response.assistant_message);
      }
    } catch (sendError) {
      setError(errorMessage(sendError));
      setDraft(text);
      setThinking(false);
    } finally {
      setBusy(false);
    }
  }

  function handleLookFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setLookError('Choose a JPEG, PNG or WebP image.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setLookError('Image is larger than 8 MB. Pick a smaller picture.');
      return;
    }
    setLookError(null);
    setLookConsent(false);
    setLookPrompt('What is in this image?');
    setLookPreview((previous) => {
      if (previous) URL.revokeObjectURL(previous);
      return URL.createObjectURL(file);
    });
    setLookFile(file);
  }

  function cancelLook() {
    if (lookBusy) return;
    setLookFile(null);
    setLookPreview((previous) => {
      if (previous) URL.revokeObjectURL(previous);
      return null;
    });
    setLookConsent(false);
    setLookError(null);
    setLookPrompt('What is in this image?');
  }

  async function submitLook() {
    if (!lookFile || !lookConsent || !activePersona || busy || lookBusy) return;
    unlockAudio();
    stopSpeech();
    clearVideo();
    setLookBusy(true);
    setLookError(null);
    setError(null);
    setBusy(true);
    setThinking(true);
    try {
      let conversationId = activeConversationId;
      if (!conversationId) {
        const created = await api.createConversation(activePersona.id);
        conversationId = created.id;
        setActiveConversationId(created.id);
        setConversations((previous) => [created, ...previous]);
      }
      const response = await api.lookAtImage(
        conversationId,
        lookFile,
        lookPrompt.trim() || 'What is in this image?',
        lookConsent,
      );
      setMessages((previous) => [
        ...previous,
        response.user_message,
        response.assistant_message,
      ]);
      setConversations((previous) => [
        response.conversation,
        ...previous.filter((item) => item.id !== response.conversation.id),
      ]);
      setPendingAction(response.pending_action ?? null);
      setSafetyCard(response.safety ?? null);
      setThinking(false);
      setLookBusy(false);
      setBusy(false);
      cancelLook();
      if (!response.pending_action) {
        void speak(response.assistant_message.content, activePersona, response.assistant_message);
      }
      return;
    } catch (lookFailure) {
      setLookError(errorMessage(lookFailure));
    } finally {
      setLookBusy(false);
      setBusy(false);
      setThinking(false);
    }
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  }

  function approveWithEdits() {
    if (!pendingAction) return;
    const original = pendingAction.arguments?.note;
    if (typeof original === 'string' && (pendingAction.editable_fields ?? []).includes('note')) {
      const edited = approvalDraft.trim();
      if (!edited) {
        setError('Note text cannot be empty. Edit it or decline.');
        return;
      }
      void resolveApproval(true, edited === original ? undefined : { note: edited });
      return;
    }
    void resolveApproval(true);
  }

  async function handlePrivacyChanged(scopes: string[]) {
    if (!activePersona) return;
    try {
      const refreshed = await api.persona(activePersona.id);
      handlePersonaUpdated(refreshed);
      const items = await api.conversations();
      setConversations(items);
      if (
        scopes.includes('conversations') ||
        (activeConversationId && !items.some((item) => item.id === activeConversationId))
      ) {
        setActiveConversationId(null);
        setMessages([]);
        setPendingAction(null);
      }
    } catch (refreshError) {
      setError(errorMessage(refreshError));
    }
  }

  async function rememberMessage(message: Message) {
    if (!activeConversationId || rememberedIds.has(message.id)) return;
    setError(null);
    try {
      await api.rememberMessage(activeConversationId, message.id);
      setRememberedIds((previous) => new Set(previous).add(message.id));
    } catch (rememberError) {
      setError(errorMessage(rememberError));
    }
  }

  async function startCoachScenario(scenario: CoachScenario) {
    if (!activePersona || busy) return;
    stopSpeech();
    clearVideo();
    setPendingAction(null);
    setCoachScorecard(null);
    setCoachFeedbackError(null);
    setError(null);
    setBusy(true);
    setThinking(true);
    try {
      const result = await api.startCoachSession(activePersona.id, scenario.id);
      setConversations((previous) => [
        result.conversation,
        ...previous.filter((item) => item.id !== result.conversation.id),
      ]);
      setActiveConversationId(result.conversation.id);
      setMessages([result.assistant_message]);
      setCoachSessions((previous) => [
        ...previous.filter((session) => session.id !== result.session.id),
        result.session,
      ]);
      setCoachScorecard(result.session.scorecard ?? null);
      setDraft('');
      if (result.assistant_message.content) {
        void speak(result.assistant_message.content, activePersona, result.assistant_message);
      }
      textareaRef.current?.focus();
    } catch (startError) {
      setError(errorMessage(startError));
    } finally {
      setBusy(false);
      setThinking(false);
    }
  }

  async function requestCoachFeedback() {
    if (!activeConversationId || coachFeedbackBusy) return;
    setCoachFeedbackBusy(true);
    setCoachFeedbackError(null);
    try {
      const result = await api.coachFeedback(activeConversationId);
      setCoachScorecard(result);
      setCoachSessions((previous) =>
        previous.map((session) =>
          session.conversation_id === activeConversationId
            ? {
                ...session,
                scorecard: result,
                completed_at: result.created_at ?? session.completed_at,
              }
            : session,
        ),
      );
    } catch (feedbackError) {
      setCoachFeedbackError(errorMessage(feedbackError));
    } finally {
      setCoachFeedbackBusy(false);
    }
  }

  function tryCoachDrill() {
    const drill = displayedCoachScorecard?.next_drill?.trim();
    if (!drill || busy) return;
    setCoachScorecard(null);
    setCoachFeedbackError(null);
    void sendMessage(drill);
  }

  function askCoachAboutFeedback() {
    if (!displayedCoachScorecard || busy) return;
    void sendMessage(buildCoachFeedbackMessage(displayedCoachScorecard));
  }

  function turnCoachIntoClip() {
    const lastUserAnswer =
      [...messages].reverse().find((message) => message.role === 'user')?.content ?? null;
    const script = buildCoachClipScript(displayedCoachScorecard, lastUserAnswer);
    navigate('/present/new', { state: { script } });
  }

  async function startLiveCall() {
    if (!activePersona || busy || !canRecord || !voiceReady) return;
    stopSpeech();
    clearVideo();
    setError(null);
    try {
      let conversationId = activeConversationId;
      if (!conversationId) {
        const created = await api.createConversation(activePersona.id);
        conversationId = created.id;
        setActiveConversationId(created.id);
        setConversations((previous) => [created, ...previous]);
      }
      setLiveOpen(true);
    } catch (liveError) {
      setError(errorMessage(liveError));
    }
  }

  function closeLiveCall() {
    setLiveOpen(false);
    if (activeConversationId) {
      void api
        .conversation(activeConversationId)
        .then((detail) => setMessages(detail.messages))
        .catch(() => undefined);
      void api.conversations().then(setConversations).catch(() => undefined);
    }
  }

  async function signOut() {
    try {
      await api.authLogout();
    } catch {
      // ignore sign-out transport errors and return to the login screen anyway
    }
    stopSpeech();
    clearVideo();
    setAuth({ auth_mode: 'accounts', authenticated: false, user: null, registration_open: true });
    setAuthEpoch((value) => value + 1);
  }

  async function installApp() {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } catch {
      // The browser withdrew the install prompt; nothing else to do.
    }
    setInstallPrompt(null);
  }

  const showingAuthGate = Boolean(auth && auth.auth_mode === 'accounts' && !auth.authenticated);

  const stageMenuGroups: OverflowMenuGroup[] = [];
  if (activePersona) {
    stageMenuGroups.push({
      id: 'persona',
      label: 'Persona',
      items: [
        {
          id: 'edit-persona',
          label: 'Edit persona',
          disabled: busy,
          title: 'Edit persona, photo, voice and memory notes',
          onSelect: () => {
            stopSpeech();
            navigate(`/personas/${activePersona.id}`);
          },
        },
        ...(meta?.capabilities.vision !== false
          ? [
              {
                id: 'look',
                label: 'Look at an image',
                disabled: busy || lookBusy || recording || transcribing,
                title: 'Share one image for this request only — not saved',
                onSelect: () => lookInputRef.current?.click(),
              },
            ]
          : []),
        {
          id: 'new-persona',
          label: 'New persona',
          disabled: busy,
          onSelect: () => navigate('/personas/new'),
        },
      ],
    });
    if (voices.length > 0 && !activePersona.voice_ready) {
      stageMenuGroups.push({
        id: 'voice',
        label: 'Voice',
        items: voices.map((voice) => ({
          id: `voice-${voice.id}`,
          label: `${voice.name}${voice.id === effectiveVoiceId ? ' (current)' : ''}`,
          disabled: busy || videoBusy,
          onSelect: () => void changeVoice(voice.id),
        })),
      });
    }
  }
  const shareExportItems = [
    ...(activeConversationId
      ? [
          {
            id: 'share',
            label: 'Share link',
            title: 'Create a read-only share link for this conversation',
            onSelect: () => setShareOpen(true),
          },
          {
            id: 'export',
            label: 'Export conversation',
            title: 'Choose an export format for this conversation',
            onSelect: () => setExportOpen(true),
          },
        ]
      : []),
  ];
  if (shareExportItems.length > 0) {
    stageMenuGroups.push({ id: 'share-export', label: 'Share & export', items: shareExportItems });
  }
  const toolsItems = [
    ...(meta?.capabilities.tools
      ? [
          {
            id: 'notes',
            label: 'Notes',
            title: 'Notes saved by the assistant after your approval',
            onSelect: () => {
              stopSpeech();
              setNotesOpen(true);
            },
          },
        ]
      : []),
    {
      id: 'tasks',
      label: 'Tasks & reminders',
      title: 'Reminders and local task centre',
      onSelect: () => {
        stopSpeech();
        setTasksOpen(true);
      },
    },
    ...(activePersona
      ? [
          {
            id: 'channels',
            label: 'Channels',
            title: 'Create visitor channels and embed this persona on a website',
            onSelect: () => {
              stopSpeech();
              setChannelsOpen(true);
            },
          },
          {
            id: 'privacy',
            label: 'Privacy & data',
            title: 'Review and delete this persona’s data with receipts',
            onSelect: () => {
              stopSpeech();
              setPrivacyOpen(true);
            },
          },
        ]
      : []),
    {
      id: 'wellbeing',
      label: 'Wellbeing',
      title: 'Minor mode, gentle time limits and quiet hours',
      onSelect: () => {
        stopSpeech();
        setWellbeingOpen(true);
      },
    },
    ...(meta?.capabilities.tools
      ? [
          {
            id: 'audit',
            label: 'Audit log',
            title: 'Local audit log of approvals and tool actions',
            onSelect: () => {
              stopSpeech();
              setAuditOpen(true);
            },
          },
        ]
      : []),
    {
      id: 'mcp',
      label: 'MCP connectors',
      title: 'Allowlist tools, health checks and approval-gated calls',
      onSelect: () => {
        stopSpeech();
        navigate('/labs?section=connectors');
      },
    },
    {
      id: 'analytics',
      label: 'Local insights',
      title: 'Opt-in local analytics and CSV export',
      onSelect: () => {
        stopSpeech();
        setAnalyticsOpen(true);
      },
    },
  ];
  stageMenuGroups.push({ id: 'tools', label: 'Tools & records', items: toolsItems });
  stageMenuGroups.push({
    id: 'status',
    label: 'Status',
    items: [
      {
        id: 'status-line',
        label: `${statusLabel} · ${studioBadgeLabel}`,
        title: studioBadgeTitle,
        disabled: true,
        onSelect: () => undefined,
      },
      {
        id: 'models-device',
        label: 'Models & device',
        title: 'See the configured model, endpoint and what leaves this machine',
        onSelect: () => setModelDialogOpen(true),
      },
    ],
  });
  stageMenuGroups.push({
    id: 'help',
    label: 'Help',
    items: [
      {
        id: 'about',
        label: `Avatar v${meta?.version ?? '0.1.0'}`,
        disabled: true,
        onSelect: () => undefined,
      },
    ],
  });
  if (auth?.auth_mode === 'accounts' && auth.user) {
    stageMenuGroups.push({
      id: 'account',
      label: 'Account',
      items: [
        {
          id: 'sign-out',
          label: 'Sign out',
          title: `Signed in as ${auth.user.username}`,
          onSelect: () => void signOut(),
        },
      ],
    });
  }

  const roomMenuGroups: OverflowMenuGroup[] = [
    {
      id: 'room-view',
      label: 'View',
      items: [
        {
          id: 'calm',
          label: calmMode ? 'Turn Calm mode off' : 'Turn Calm mode on',
          title: 'Hide the avatar picture and motion; text and voice still work',
          onSelect: () => setCalmMode((value) => !value),
        },
      ],
    },
    ...(activePersona?.mode === 'companion' || activePersona?.mode === 'coach'
      ? [
          {
            id: 'room-talk',
            label: 'Conversation',
            items: [
              {
                id: 'real-talk',
                label: realTalk ? 'Turn Real talk off' : 'Turn Real talk on',
                title:
                  'Ask for a plain, out-of-character reply with no role-play, guilt or pressure',
                onSelect: () => setRealTalk((value) => !value),
              },
              ...(activePersona?.mode === 'coach' && activeConversationId
                ? [
                    {
                      id: 'coach-feedback-request',
                      label: 'Get coach feedback',
                      title: 'Score this practice and show feedback inline',
                      onSelect: () => void requestCoachFeedback(),
                    },
                  ]
                : []),
            ],
          },
        ]
      : []),
  ];

  if (showingAuthGate && auth) {
    return <AuthScreen status={auth} onAuthed={() => setAuthEpoch((value) => value + 1)} />;
  }

  return (
    <div className={`app-shell ${calmMode ? 'is-calm' : ''}`}>
      <audio ref={unlockAudioRef} className="tts-audio" playsInline preload="auto" aria-hidden="true" />
      <aside className="rail" aria-label="Studio navigation">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <span />
          </div>
          <div>
            <div className="brand-name">AVATAR</div>
            <div className="brand-tag">private persona studio</div>
          </div>
        </div>

        <button
          type="button"
          className="new-chat-button"
          onClick={startNewConversation}
          disabled={busy}
        >
          <span aria-hidden="true">+</span> New conversation
        </button>
        <button
          type="button"
          className="mobile-recents-button"
          onClick={() => setRecentsOpen(true)}
          aria-label="Recent conversations"
        >
          Recents
        </button>

        <section className="rail-section">
          <div className="rail-heading">
            <span>Personas</span>
            <span className="rail-heading-actions">
              <button
                type="button"
                className="text-button"
                onClick={() => navigate('/personas/new')}
                title="Create a new persona from a purpose"
              >
                + New persona
              </button>
            </span>
          </div>
          <ul className="persona-list">
            {personas.map((persona) => (
              <li key={persona.id}>
                <button
                  type="button"
                  className={`persona-item ${persona.id === activePersonaId ? 'is-active' : ''}`}
                  onClick={() => void selectPersona(persona.id)}
                  aria-current={persona.id === activePersonaId ? 'true' : undefined}
                  aria-label={personaDisplayName(persona)}
                  disabled={busy && persona.id !== activePersonaId}
                >
                  <span className={`persona-thumb mode-${persona.mode}`}>
                    {persona.photo_url ? (
                      <img src={persona.photo_url} alt="" />
                    ) : (
                      initials(persona.name)
                    )}
                  </span>
                  <span className="persona-copy">
                    <span className="persona-name">{persona.name}</span>
                    <span className="persona-tagline">
                      {personaRoleLabel(persona)}
                      {persona.tagline ? ` ? ${persona.tagline}` : ''}
                    </span>
                  </span>
                  <span className={`mode-dot mode-${persona.mode}`} title={persona.mode} />
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="rail-section recent-section">
          <div className="rail-heading">
            <span>Recent</span>
          </div>
          {personaConversations.length === 0 ? (
            <p className="rail-empty">No conversations yet.</p>
          ) : (
            <ul className="conversation-list">
              {personaConversations.slice(0, 8).map((conversation) => (
                <li key={conversation.id}>
                  <button
                    type="button"
                    className={`conversation-item ${
                      conversation.id === activeConversationId ? 'is-active' : ''
                    }`}
                    onClick={() => void openConversation(conversation)}
                    disabled={busy}
                  >
                    <span className="conversation-title">{conversation.title}</span>
                    <span className="conversation-time">
                      {formatTime(conversation.updated_at)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <footer className="rail-footer">
          <button
            type="button"
            className="provider-pill provider-pill-button"
            title={modelStatusTitle}
            aria-haspopup="dialog"
            onClick={() => setModelDialogOpen(true)}
          >
            <span className={`status-dot ${meta?.provider.mock ? 'is-mock' : 'is-live'}`} />
            {modelStatusLabel}
          </button>
          <span className="version">v{meta?.version ?? '0.1.0'}</span>
          {installPrompt && (
            <button type="button" className="text-button install-button" onClick={() => void installApp()}>
              Install app
            </button>
          )}
        </footer>
      </aside>

      <main className="stage">
        <header className="stage-header">
          <div className="stage-title">
            {activePersona && (
              <button
                type="button"
                className="mobile-cast-button"
                onClick={() => setCastOpen(true)}
                aria-label={`Switch persona, current ${personaDisplayName(activePersona)}`}
              >
                <span className={`persona-thumb mode-${activePersona.mode}`} aria-hidden="true">
                  {activePersona.photo_url ? (
                    <img src={activePersona.photo_url} alt="" />
                  ) : (
                    initials(activePersona.name)
                  )}
                </span>
              </button>
            )}
            <p className="eyebrow">
              {activeCoachSession
                ? `${activeCoachSession.scenario.title} · session ${coachSessionNumber}`
                : activeMode?.label ?? 'Just talk'}
            </p>
            {activePersona ? (
              <h1>
                <button
                  type="button"
                  className="persona-title-button"
                  onClick={() => {
                    stopSpeech();
                    navigate(`/personas/${activePersona.id}`);
                  }}
                  disabled={busy}
                  title="Open persona workspace"
                >
                  {personaDisplayName(activePersona)}
                </button>
              </h1>
            ) : (
              <h1>Avatar</h1>
            )}
            <p className="stage-subtitle">
              {activePersona?.tagline || activeMode?.description || 'Your own AI persona, on your machine.'}
            </p>
          </div>
          <div className="stage-status">
            {activePersona && (
              <button
                type="button"
                className="presenter-button"
                onClick={() => navigate('/present/new')}
                disabled={busy || videoBusy}
                title="Open the Present studio"
              >
                <Icon name="play" size={14} /> Presenter studio
              </button>
            )}
            <span
              role="status"
              aria-live="polite"
              aria-atomic="true"
              className={`status-badge ${thinking ? 'is-thinking' : speaking ? 'is-speaking' : ''}`}
            >
              <span className="status-dot" />
              <span className="status-label">{statusLabel}</span>
            </span>
            <span className="local-badge" title={studioBadgeTitle}>
              {studioBadgeLabel}
            </span>
            <OverflowMenu
              label="Studio menu"
              groups={stageMenuGroups}
              triggerClassName="header-menu-trigger"
              menuClassName="header-menu-list"
            />
          </div>
        </header>

        {!online && (
          <div className="offline-banner" role="status">
            You&apos;re offline — messages and calls will work again when the connection returns.
            Your draft is kept.
          </div>
        )}

        {wellbeing?.minor_mode && (
          <div className="wellbeing-banner" role="status">
            <span>
              <strong>Minor mode is on.</strong> Companion-mode chat and voice cloning are
              disabled
              {wellbeing.daily_minutes > 0
                ? ` · gentle session limit ${wellbeing.daily_minutes} min`
                : ''}
              .
            </span>
            <button
              type="button"
              className="text-button"
              onClick={() => setWellbeingOpen(true)}
            >
              Wellbeing settings
            </button>
          </div>
        )}

        {wellbeing?.quiet_hours_active && (
          <div className="quiet-hours-note" role="note">
            Quiet hours are active ({wellbeing.quiet_hours_start}–{wellbeing.quiet_hours_end}) —
            reminder banners and the break prompt are paused.
          </div>
        )}

        {notifications.length > 0 && (
          <div className="task-notifications" role="status" aria-live="polite">
            {notifications.map((task) => (
              <div key={task.id} className="task-notification">
                <span className="task-notification-dot" aria-hidden="true" />
                <span className="task-notification-copy">
                  <strong>Reminder:</strong> {task.title}
                </span>
                <span className="note-meta">due {formatTime(task.due_at)}</span>
                <button
                  type="button"
                  className="ghost-button small-button"
                  onClick={() => void dismissNotification(task.id)}
                >
                  Dismiss
                </button>
              </div>
            ))}
          </div>
        )}

        {likenessNotice && (
          <div className="likeness-banner" role="status">
            <span>{likenessNotice}</span>
            <button
              type="button"
              onClick={() => setLikenessNotice(null)}
              aria-label="Dismiss likeness warning"
            >
              <Icon name="close" size={18} />
            </button>
          </div>
        )}

        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} aria-label="Dismiss error">
              <Icon name="close" size={18} />
            </button>
          </div>
        )}

        {loading ? (
          <div className="loading-state">Opening your studio…</div>
        ) : !activePersona ? (
          <div className="loading-state">
            No personas yet.{' '}
            <button
              type="button"
              className="text-button"
              onClick={() => navigate('/personas/new')}
            >
              Create one
            </button>
          </div>
        ) : (
          <div className="room">
            <div className="mobile-presence-strip" aria-label={`${activePersona.name} presence`}>
              <span className="mobile-presence-thumb" aria-hidden="true">
                {activePersona.photo_url ? (
                  <img src={activePersona.photo_url} alt="" />
                ) : (
                  initials(activePersona.name)
                )}
              </span>
              <span className="mobile-presence-copy">
                <strong>{activePersona.name}</strong>
                <span>
                  {thinking
                    ? 'Thinking…'
                    : speaking
                      ? 'Speaking…'
                      : activeMode?.label ?? activePersona.mode}
                </span>
              </span>
              <span
                className={`status-dot ${thinking || speaking ? 'is-live' : ''}`}
                aria-hidden="true"
              />
            </div>
            <section
              className={`presence ${videoUrl ? 'has-video' : ''}`}
              aria-label={`${activePersona.name} presence`}
            >
              <div
                className={`presence-card ${thinking ? 'is-thinking' : ''} ${
                  speaking ? 'is-speaking' : ''
                } emotion-${presenceDelivery.emotion} gesture-${presenceDelivery.gesture}`}
                data-emotion={presenceDelivery.emotion}
                data-gesture={presenceDelivery.gesture}
                data-intensity={presenceDelivery.intensity}
              >
                <div className="presence-grid" aria-hidden="true" />
                <div className="presence-glow" aria-hidden="true" />
                <div className="presence-frame">
                  {activePersona.photo_url ? (
                    <img
                      src={activePersona.photo_url}
                      alt={`${activePersona.name} portrait`}
                      className="presence-photo"
                    />
                  ) : (
                    <CompanionFace name={activePersona.name} />
                  )}
                  <div className="presence-gaze" aria-hidden="true" />
                  <div className="presence-blink" aria-hidden="true" />
                  {videoUrl && (
                    <video
                      className={`presence-video ${videoFading ? 'is-fading' : ''}`}
                      src={videoUrl}
                      controls
                      autoPlay
                      playsInline
                      aria-label={`${activePersona.name} lip-synced video reply`}
                      onPlay={() => {
                        setVideoFading(false);
                        setSpeaking(true);
                      }}
                      onPause={() => setSpeaking(false)}
                      onEnded={finishVideoPlayback}
                      onError={finishVideoPlayback}
                    />
                  )}
                  {videoBusy && (
                    <div className="video-busy" role="status">
                      Rendering lip-sync…
                    </div>
                  )}
                </div>
                <div className="presence-footer">
                  <span className="presence-label">{activePersona.name}</span>
                  <span className="presence-mode">{activeMode?.label ?? activePersona.mode}</span>
                  {activePersona.voice_ready && (
                    <span className="presence-mode presence-voice-badge">Custom voice</span>
                  )}
                  <button
                    type="button"
                    className="presence-mode presence-ai-badge provenance-button"
                    onClick={() => setProvenanceOpen(true)}
                    title="How this was made — AI label, voice consent, models, hashes and audit"
                  >
                    AI-generated · How this was made
                  </button>
                </div>
                <div className="waveform" aria-hidden="true">
                  {Array.from({ length: 7 }).map((_, index) => (
                    <span key={index} style={{ animationDelay: `${index * 90}ms` }} />
                  ))}
                </div>
              </div>
              <p className="presence-caption">{presenceCaption}</p>
            </section>

            <section className="conversation" aria-label="Conversation">
              <div className="conversation-topline">
                <OverflowMenu
                  label="Room options"
                  groups={roomMenuGroups}
                  triggerClassName="room-menu-trigger"
                  menuClassName="room-menu-list"
                />
              </div>
              {meta?.provider.mock && !showWelcome && messages.length > 0 && <DemoBanner />}
              {calmMode && (
                <p className="calm-note" role="note">
                  Calm mode is on — the avatar picture and motion are hidden. Text and voice still
                  work.
                </p>
              )}
              {realTalk && (activePersona.mode === 'companion' || activePersona.mode === 'coach') && (
                <p className="real-talk-note" role="note">
                  Real talk is on — {activePersona.name} will answer plainly, out of character, with
                  no role-play or pressure. Turn it off from the room menu.
                </p>
              )}
              <div
                className="transcript"
                ref={transcriptRef}
                role="log"
                aria-live="polite"
                aria-relevant="additions text"
                aria-label={`Conversation with ${activePersona.name}`}
              >
                {showWelcome ? (
                  <WelcomePanel
                    onChoose={(path) => void chooseWelcomePath(path)}
                    onSkip={markWelcomeDone}
                    disabled={busy}
                  />
                ) : messages.length === 0 && !thinking ? (
                  <EmptyConversation
                    persona={activePersona}
                    roleLabel={activeMode?.label}
                    description={`${activeMode?.description ?? 'Start a conversation'} — with ${personaDisplayName(activePersona)}.`}
                    suggestions={
                      SUGGESTIONS_BY_MODE[activePersona.mode] ?? SUGGESTIONS_BY_MODE.companion
                    }
                    scenarios={coachScenarios}
                    focusedScenarioId={focusedScenarioId}
                    busy={busy}
                    demoNotice={meta?.provider.mock ? <DemoBanner /> : undefined}
                    onStartScenario={(scenario) => void startCoachScenario(scenario)}
                    onSuggestion={(suggestion) => {
                      setDraft(suggestion);
                      textareaRef.current?.focus();
                    }}
                    onAddDocuments={() => {
                      stopSpeech();
                      navigate(`/personas/${activePersona.id}/knowledge`);
                    }}
                  />
                ) : (
                  messages.map((message) => (
                    <article
                      key={message.id}
                      className={`message message-${message.role}`}
                      data-emotion={message.emotion || 'neutral'}
                      data-gesture={message.gesture || 'none'}
                    >
                      <div className="message-meta">
                        <span>
                          {message.role === 'assistant' ? activePersona.name : 'You'}
                        </span>
                        <time dateTime={message.created_at}>{formatTime(message.created_at)}</time>
                      </div>
                      <p className="message-content">{message.content}</p>
                      {(message.role === 'user' ||
                        (message.role === 'assistant' &&
                          (voiceReady || (lipsyncReady && activePersona.photo_url)))) && (
                        <div className="message-actions">
                          {message.role === 'assistant' && voiceReady && (
                            <button
                              type="button"
                              className="video-button"
                              onClick={() => playMessage(message)}
                              title="Play this reply aloud on this device"
                            >
                              <Icon name="play" size={14} /> Play reply
                            </button>
                          )}
                          {message.role === 'assistant' &&
                            lipsyncReady &&
                            activePersona.photo_url && (
                              <button
                                type="button"
                                className="video-button"
                                onClick={() => void makeVideo(message)}
                                disabled={videoBusy || busy}
                              >
                                {videoBusy ? (
                                  'Rendering video…'
                                ) : (
                                  <>
                                    <Icon name="play" size={14} /> Video reply
                                  </>
                                )}
                              </button>
                            )}
                          {message.role === 'user' && (
                            <button
                              type="button"
                              className="remember-button"
                              onClick={() => void rememberMessage(message)}
                              disabled={rememberedIds.has(message.id) || busy}
                              title={`Save this message to ${activePersona.name}'s memory with its source quote`}
                            >
                              {rememberedIds.has(message.id) ? (
                                <>
                                  <Icon name="check" size={14} /> Remembered
                                </>
                              ) : (
                                <>
                                  <Icon name="plus" size={14} /> Remember this
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  ))
                )}
                {thinking && (
                  <div className="thinking-row" aria-label={`${activePersona.name} is thinking`}>
                    <span />
                    <span />
                    <span />
                  </div>
                )}
                {activePersona.mode === 'coach' &&
                  activeConversationId &&
                  displayedCoachScorecard && (
                    <CoachInlineFeedback
                      scorecard={displayedCoachScorecard}
                      personaName={activePersona.name}
                      busy={coachFeedbackBusy}
                      error={coachFeedbackError}
                      onTryDrill={tryCoachDrill}
                      onAskAbout={askCoachAboutFeedback}
                      onTurnIntoClip={turnCoachIntoClip}
                      onScoreAgain={() => void requestCoachFeedback()}
                    />
                  )}
                {activePersona.mode === 'coach' &&
                  activeConversationId &&
                  !displayedCoachScorecard &&
                  userTurnCount >= 3 && (
                    <section className="coach-inline-prompt" aria-label="Practice feedback">
                      <div>
                        <p className="eyebrow">Practice check-in</p>
                        <p>
                          You&apos;ve had a few turns. Ready to see what worked and what to try
                          next?
                        </p>
                      </div>
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => void requestCoachFeedback()}
                        disabled={coachFeedbackBusy}
                      >
                        {coachFeedbackBusy ? 'Scoring…' : 'End & get feedback'}
                      </button>
                      {coachFeedbackError && (
                        <p className="form-error" role="alert">
                          {coachFeedbackError}
                        </p>
                      )}
                    </section>
                  )}
                {pendingAction && (
                  <div className="approval-card" role="group" aria-label="Approval required">
                    <p className="approval-title">
                      Approval required · {pendingAction.tool_name}
                      {pendingAction.risk && (
                        <span className={`risk-badge risk-${pendingAction.risk}`}>
                          {pendingAction.risk === 'safe'
                            ? 'read-only'
                            : pendingAction.risk === 'dangerous'
                              ? 'high risk'
                              : 'needs approval'}
                        </span>
                      )}
                    </p>
                    <p className="approval-summary">{pendingAction.summary}</p>
                    {typeof pendingAction.arguments?.note === 'string' &&
                      (pendingAction.editable_fields ?? []).includes('note') && (
                        <label className="field approval-edit">
                          <span className="field-label">Note to save (editable before approving)</span>
                          <textarea
                            value={approvalDraft}
                            onChange={(event) => setApprovalDraft(event.target.value)}
                            rows={2}
                            maxLength={2000}
                            disabled={approving}
                          />
                        </label>
                      )}
                    {pendingAction.expires_at && (
                      <p className="approval-expiry">
                        Ask again if not decided by {formatTime(pendingAction.expires_at)}
                      </p>
                    )}
                    <div className="approval-actions">
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => approveWithEdits()}
                        disabled={approving}
                      >
                        {approving ? 'Working…' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        className="ghost-button"
                        onClick={() => void resolveApproval(false)}
                        disabled={approving}
                      >
                        Decline
                      </button>
                    </div>
                    <p className="approval-note">
                      Decisions only happen on this screen - never by voice or automatically.
                    </p>
                  </div>
                )}
                {safetyCard && (
                  <section className="safety-card" role="region" aria-label="Support resources">
                    <p className="eyebrow">Support · You are not alone</p>
                    <h3>{safetyCard.title}</h3>
                    <p className="safety-message">{safetyCard.message}</p>
                    <ul className="safety-helplines">
                      {safetyCard.helplines.map((helpline) => (
                        <li key={helpline.name}>
                          <span className="helpline-region">{helpline.region}</span>
                          <strong>{helpline.name}</strong>
                          <span>{helpline.contact}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="safety-actions">
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => setSafetyCard(null)}
                      >
                        {safetyCard.decline_label}
                      </button>
                    </div>
                  </section>
                )}
              </div>

              {breakReminder && activePersona && (
                <div className="break-banner" role="status">
                  <p>{breakCopy(activePersona.language).message}</p>
                  <div className="break-actions">
                    <button
                      type="button"
                      className="ghost-button small-button"
                      onClick={() => {
                        setBreakReminder(false);
                        setBreakTimerKey((value) => value + 1);
                      }}
                    >
                      {breakCopy(activePersona.language).breakLabel}
                    </button>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => {
                        setBreakReminder(false);
                        setBreakTimerKey((value) => value + 1);
                      }}
                    >
                      {breakCopy(activePersona.language).continueLabel}
                    </button>
                  </div>
                </div>
              )}

              {lookFile && (
                <section className="look-panel" aria-label="Share one image">
                  <div className="look-preview">
                    {lookPreview && <img src={lookPreview} alt="Image selected for this request" />}
                  </div>
                  <div className="look-copy">
                    <p className="look-indicator">
                      <span className="look-dot" aria-hidden="true" /> Sharing one image — sent
                      once for this request, never stored
                    </p>
                    <label className="sr-only" htmlFor="look-prompt">
                      Question about the image
                    </label>
                    <input
                      id="look-prompt"
                      type="text"
                      value={lookPrompt}
                      onChange={(event) => setLookPrompt(event.target.value)}
                      maxLength={500}
                      placeholder="What should I look at?"
                      disabled={lookBusy}
                    />
                    <label className="checkbox-inline">
                      <input
                        type="checkbox"
                        checked={lookConsent}
                        onChange={(event) => setLookConsent(event.target.checked)}
                        disabled={lookBusy}
                      />
                      <span>
                        Send this one image to the configured vision model for this request. It is
                        not stored or reused.
                      </span>
                    </label>
                    {lookError && (
                      <p className="form-error" role="alert">
                        {lookError}
                      </p>
                    )}
                    <div className="look-actions">
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => void submitLook()}
                        disabled={!lookConsent || lookBusy || busy}
                      >
                        {lookBusy ? 'Looking…' : 'Look at this'}
                      </button>
                      <button
                        type="button"
                        className="ghost-button"
                        onClick={cancelLook}
                        disabled={lookBusy}
                      >
                        Stop sharing
                      </button>
                    </div>
                  </div>
                </section>
              )}

              <form
                className="composer"
                onSubmit={(event) => {
                  event.preventDefault();
                  void sendMessage();
                }}
              >
                {meta?.capabilities.vision !== false && (
                  <>
                    <input
                      ref={lookInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={handleLookFile}
                      aria-label="Choose one image to look at"
                    />
                    <button
                      type="button"
                      className="look-button"
                      onClick={() => lookInputRef.current?.click()}
                      disabled={busy || lookBusy || recording || transcribing}
                      title="Share one image for this request only — not saved"
                      aria-label="Look at an image"
                    >
                      <Icon name="image" size={16} />
                      <span className="button-label">Look</span>
                    </button>
                  </>
                )}
                {canRecord && (
                  <button
                    type="button"
                    className={`mic-button ${recording ? 'is-recording' : ''}`}
                    onClick={() => void toggleRecording()}
                    disabled={busy || transcribing}
                    aria-label={recording ? 'Stop recording' : 'Record voice message'}
                    aria-pressed={recording}
                    title={recording ? 'Stop recording' : 'Record voice message'}
                  >
                    {recording ? (
                      <Icon name="stop" size={16} />
                    ) : (
                      <Icon name="mic" size={18} />
                    )}
                  </button>
                )}
                {canRecord && voiceReady && (
                  <>
                    <button
                      type="button"
                      className="call-check-button"
                      onClick={() => setPreflightOpen(true)}
                      title="Test the connection, microphone and audio output before going live"
                      aria-label="Set up live call"
                    >
                      <Icon name="check" size={16} />
                      <span className="button-label">Set up live</span>
                    </button>
                    <button
                      type="button"
                      className="live-call-button"
                      onClick={() => void startLiveCall()}
                      disabled={busy || transcribing || recording || !online}
                      title="Go live: talk hands-free and interrupt by speaking"
                      aria-label="Go live"
                    >
                      <Icon name="record" size={16} />
                      <span className="button-label">Go live</span>
                    </button>
                  </>
                )}
                <label className="sr-only" htmlFor="composer-input">
                  Message {activePersona.name}
                </label>
                <textarea
                  id="composer-input"
                  ref={textareaRef}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  placeholder={`Message ${activePersona.name}…`}
                  rows={1}
                  maxLength={8000}
                  disabled={busy}
                />
                {voiceReady && (
                  <button
                    type="button"
                    className={`composer-voice-button ${voiceEnabled ? 'is-on' : ''}`}
                    aria-pressed={voiceEnabled}
                    aria-label="Spoken replies"
                    title={voiceEnabled ? 'Spoken replies are on — tap to mute' : 'Spoken replies are off — tap to unmute'}
                    onClick={() => {
                      if (voiceEnabled) stopSpeech();
                      else unlockAudio();
                      setVoiceEnabled((value) => !value);
                    }}
                  >
                    <Icon name={voiceEnabled ? 'speakerOn' : 'speakerOff'} size={18} />
                  </button>
                )}
                <button
                  type="submit"
                  className="send-button"
                  disabled={busy || !draft.trim()}
                  aria-label="Send message"
                >
                  <Icon name="send" size={18} />
                </button>
              </form>
              <p className="composer-hint">
                {realTalk ? 'Real talk is on — replies are plain and out of character. ' : ''}
                {canRecord
                  ? 'Enter sends · Shift+Enter adds a line · mic records voice · conversations stay on this machine.'
                  : 'Enter sends · Shift+Enter adds a line · conversations stay on this machine.'}
              </p>
            </section>
          </div>
        )}
      </main>

      {notesOpen && <NotesModal onClose={() => setNotesOpen(false)} />}
      {auditOpen && <AuditModal onClose={() => setAuditOpen(false)} />}
      {exportOpen && activeConversationId && (
        <ExportDialog
          conversationId={activeConversationId}
          conversationTitle={
            conversations.find((item) => item.id === activeConversationId)?.title ??
            'conversation'
          }
          onClose={() => setExportOpen(false)}
        />
      )}
      {shareOpen && activeConversationId && activePersona && (
        <ShareDialog
          resourceType="conversation"
          resourceId={activeConversationId}
          label={`${personaDisplayName(activePersona)} · ${activeConversationId}`}
          onClose={() => setShareOpen(false)}
        />
      )}
      {coachOpen && activePersona && (
        <CoachFeedbackModal
          persona={activePersona}
          conversationId={activeConversationId}
          onClose={() => {
            setCoachOpen(false);
          }}
        />
      )}
      {liveOpen && activePersona && activeConversationId && (
        <LiveCallModal
          persona={activePersona}
          conversationId={activeConversationId}
          onClose={closeLiveCall}
        />
      )}
      {preflightOpen && (
        <CallPreflightModal
          onClose={() => setPreflightOpen(false)}
          canStartCall={Boolean(activePersona && canRecord && voiceReady && online)}
          startHint={
            !voiceReady
              ? 'The voice worker is not ready yet — start it to enable live calls.'
              : !canRecord
                ? 'Speech recognition is unavailable on the voice worker.'
                : !online
                  ? 'You are offline — reconnect to start a live call.'
                  : undefined
          }
          onStartCall={() => {
            setPreflightOpen(false);
            void startLiveCall();
          }}
        />
      )}
      {provenanceOpen && activePersona && (
        <ProvenanceModal persona={activePersona} onClose={() => setProvenanceOpen(false)} />
      )}
      {channelsOpen && activePersona && (
        <ChannelsModal persona={activePersona} onClose={() => setChannelsOpen(false)} />
      )}
      {privacyOpen && activePersona && (
        <PrivacyModal
          persona={activePersona}
          onClose={() => setPrivacyOpen(false)}
          onChanged={handlePrivacyChanged}
        />
      )}
      {tasksOpen && (
        <TasksModal
          persona={activePersona}
          onClose={() => setTasksOpen(false)}
          onChanged={refreshNotifications}
        />
      )}
      {analyticsOpen && <AnalyticsModal onClose={() => setAnalyticsOpen(false)} />}
      {wellbeingOpen && (
        <WellbeingModal
          status={
            wellbeing ?? {
              minor_mode: false,
              daily_minutes: 0,
              quiet_hours_start: '',
              quiet_hours_end: '',
              quiet_hours_active: false,
            }
          }
          onClose={() => setWellbeingOpen(false)}
          onUpdated={(updated) => {
            setWellbeing(updated);
            setBreakReminder(false);
          }}
        />
      )}
      {wellbeingLimitReached && wellbeing && (
        <Modal
          titleId="wellbeing-break-title"
          className="wellbeing-break-modal"
          onClose={() => {
            setSessionSeconds(0);
            setBreakReminder(false);
          }}
        >
            <p className="eyebrow">Wellbeing break</p>
            <h2 id="wellbeing-break-title">Time for a break</h2>
            <p className="field-hint">
              You&apos;ve been in the studio for {Math.round(sessionSeconds / 60)} minutes — the
              gentle limit is {wellbeing.daily_minutes} minutes. Stretch, drink some water, and
              come back when you&apos;re ready. Nothing is lost.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  setSessionSeconds(0);
                  setBreakReminder(false);
                }}
              >
                Start a new session
              </button>
            </div>
        </Modal>
      )}
      {meta && (
        <ModelDestinationDialog
          open={modelDialogOpen}
          onClose={() => setModelDialogOpen(false)}
          meta={meta}
        />
      )}
      <RecentsSheet
        open={recentsOpen}
        onClose={() => setRecentsOpen(false)}
        conversations={personaConversations}
        activeConversationId={activeConversationId}
        busy={busy}
        onOpen={(conversation) => {
          setRecentsOpen(false);
          void openConversation(conversation);
        }}
        onNew={() => {
          setRecentsOpen(false);
          startNewConversation();
        }}
        onDelete={(conversation) => void removeConversation(conversation)}
      />
      <CastSheet
        open={castOpen}
        onClose={() => setCastOpen(false)}
        personas={personas}
        activePersonaId={activePersonaId}
        busy={busy}
        onSelect={(personaId) => {
          setCastOpen(false);
          void selectPersona(personaId);
        }}
        onNewPersona={() => {
          setCastOpen(false);
          navigate('/personas/new');
        }}
      />
    </div>
  );
}
