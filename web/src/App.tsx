import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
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
import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { NotFound } from './components/NotFound';
import {
  PRESENTER_TEMPLATES,
  applyPresenterTemplate,
  findPresenterTemplate,
} from './presenterTemplates';
import { providerStatusLabel, providerStatusTitle } from './providerLabel';
import { APP_ROUTE_PATTERNS, ROUTES } from './routes';
import { Modal } from './ui/Modal';
import { ModelDestinationDialog } from './components/ModelDestinationDialog';
import { ModelDestinationPage } from './components/ModelDestinationPage';
import { ChannelsModal } from './components/ChannelsModal';
import { ConnectorsModal } from './components/ConnectorsModal';
import { CoachFeedbackModal } from './components/CoachFeedbackModal';
import { CoachInlineFeedback } from './components/CoachInlineFeedback';
import {
  buildCoachClipScript,
  buildCoachFeedbackMessage,
} from './coachFeedback';
import { EmbedPage } from './components/EmbedPage';
import { ImportPersonaModal } from './components/ImportPersonaModal';
import { PrivacyModal } from './components/PrivacyModal';
import { TasksModal } from './components/TasksModal';
import { LiveCallModal } from './components/LiveCallModal';
import { ProvenanceModal } from './components/ProvenanceModal';
import { ShareDialog } from './components/ShareDialog';
import { SharePage } from './components/SharePage';
import { VerifyPage } from './components/VerifyPage';
import { VoiceRecorder } from './components/VoiceRecorder';
import { ExportDialog } from './components/ExportDialog';
import { WellbeingModal } from './components/WellbeingModal';
import { downloadBlob } from './download';
import { formatTime, initials, speechLanguage, splitSpeech } from './format';
import { preparePhoto, type PreparedPhoto } from './media';
import type {
  AuthStatus,
  BackgroundTask,
  CoachScenario,
  CoachScorecard,
  CoachSession,
  Conversation,
  KnowledgeDocument,
  Memory,
  MemoryCandidate,
  Message,
  Meta,
  ModeName,
  Persona,
  PendingAction,
  PersonaCreateInput,
  PresenterScript,
  PresenterStyle,
  RenderJob,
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

interface CreatePersonaModalProps {
  modes: Meta['modes'];
  voices: VoiceOption[];
  defaultVoiceId: string;
  ttsReady: boolean;
  onClose: () => void;
  onCreated: (persona: Persona) => void;
}

function CreatePersonaModal({
  modes,
  voices,
  defaultVoiceId,
  ttsReady,
  onClose,
  onCreated,
}: CreatePersonaModalProps) {
  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [mode, setMode] = useState<ModeName>('companion');
  const [language, setLanguage] = useState('auto');
  const [voiceId, setVoiceId] = useState(
    defaultVoiceId && defaultVoiceId !== 'default'
      ? defaultVoiceId
      : voices[0]?.id ?? 'default',
  );
  const [systemPrompt, setSystemPrompt] = useState('');
  const [photoSource, setPhotoSource] = useState<File | null>(null);
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [cropSquare, setCropSquare] = useState(true);
  const [voiceFile, setVoiceFile] = useState<Blob | null>(null);
  const [voiceName, setVoiceName] = useState('voice-sample.webm');
  const [voicePreview, setVoicePreview] = useState<string | null>(null);
  const [voiceConsent, setVoiceConsent] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const firstFieldRef = useRef<HTMLInputElement>(null);
  const latestPhotoRef = useRef<string | null>(null);
  const latestVoiceRef = useRef<string | null>(null);
  latestPhotoRef.current = photo?.previewUrl ?? null;
  latestVoiceRef.current = voicePreview;

  useEffect(() => {
    firstFieldRef.current?.focus();
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (latestPhotoRef.current) URL.revokeObjectURL(latestPhotoRef.current);
      if (latestVoiceRef.current) URL.revokeObjectURL(latestVoiceRef.current);
    };
  }, [onClose]);

  async function applyPhoto(file: File, crop: boolean) {
    setPhotoBusy(true);
    setFormError(null);
    try {
      const prepared = await preparePhoto(file, crop);
      setPhoto((previous) => {
        if (previous) URL.revokeObjectURL(previous.previewUrl);
        return prepared;
      });
    } catch (photoError) {
      setPhoto((previous) => {
        if (previous) URL.revokeObjectURL(previous.previewUrl);
        return null;
      });
      setPhotoSource(null);
      setFormError(errorMessage(photoError));
    } finally {
      setPhotoBusy(false);
    }
  }

  function handlePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setPhotoSource(file);
    if (file) void applyPhoto(file, cropSquare);
  }

  function handleCropChange(checked: boolean) {
    setCropSquare(checked);
    if (photoSource) void applyPhoto(photoSource, checked);
  }

  function setVoice(blob: Blob | null, filename = 'voice-sample.webm') {
    setVoiceFile(blob);
    setVoiceName(filename);
    setVoicePreview((previous) => {
      if (previous) URL.revokeObjectURL(previous);
      return blob ? URL.createObjectURL(blob) : null;
    });
    if (!blob) setVoiceConsent(false);
  }

  function handleVoiceFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    if (file) setVoice(file, file.name);
    else setVoice(null);
  }

  async function previewVoice() {
    if (!ttsReady || previewing) return;
    setPreviewing(true);
    setFormError(null);
    try {
      const previewText = 'Hello! This is how I sound.';
      const previewLanguage =
        language.trim() && language.trim() !== 'auto' ? speechLanguage(previewText, language) : 'en';
      const blob = await api.synthesize(
        previewText,
        previewLanguage,
        undefined,
        voiceId === 'default' ? undefined : voiceId,
      );
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      audio.onerror = () => URL.revokeObjectURL(url);
      await audio.play();
    } catch (previewError) {
      setFormError(errorMessage(previewError));
    } finally {
      setPreviewing(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Give your persona a name first.');
      return;
    }
    if (voiceFile && !voiceConsent) {
      setFormError('Confirm that you have permission to clone this voice sample.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    const input: PersonaCreateInput = {
      name: trimmedName,
      tagline: tagline.trim(),
      mode,
      language: language.trim() || 'auto',
      system_prompt: systemPrompt.trim(),
      voice_id: voiceId === 'default' ? '' : voiceId,
    };
    let created: Persona | null = null;
    try {
      created = await api.createPersona(input);
      if (photo) {
        created = await api.uploadPersonaPhoto(created.id, photo.blob, photo.filename);
      }
      if (voiceFile) {
        created = await api.uploadPersonaVoice(created.id, voiceFile, voiceConsent, voiceName);
      }
      onCreated(created);
      onClose();
    } catch (error) {
      if (created) {
        await api.deletePersona(created.id).catch(() => undefined);
      }
      setFormError(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      titleId="create-persona-title"
      onClose={onClose}
      as="form"
      onSubmit={handleSubmit}
    >
        <div className="modal-head">
          <div>
            <p className="eyebrow">Persona studio</p>
            <h2 id="create-persona-title">Create a persona</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="modal-photo-row">
          <div className="photo-preview">
            {photo ? (
              <img src={photo.previewUrl} alt="Selected persona portrait preview" />
            ) : (
              <span>{photoBusy ? '…' : initials(name)}</span>
            )}
          </div>
          <div className="photo-copy">
            <label className="field-label" htmlFor="persona-photo">
              Photo <span className="optional">optional</span>
            </label>
            <input
              id="persona-photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhoto}
            />
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={cropSquare}
                onChange={(event) => handleCropChange(event.target.checked)}
              />
              <span>Crop to a square in the browser (recommended)</span>
            </label>
            <p className="field-hint">
              JPEG, PNG or WebP up to 8 MB and at least 200×200 px.{' '}
              {photo
                ? `${photo.width}×${photo.height}${photo.cropped ? ' · cropped square' : ' · original'}. `
                : ''}
              Stored locally on this machine. A photo enables lip-synced video replies.
            </p>
          </div>
        </div>

        <div className="modal-voice-row">
          <div className="voice-copy">
            <div className="voice-row-head">
              <label className="field-label" htmlFor="persona-voice">
                Voice sample <span className="optional">optional</span>
              </label>
              <button
                type="button"
                className="text-button"
                onClick={() => void previewVoice()}
                disabled={previewing || !ttsReady}
                title={ttsReady ? 'Hear the selected preset voice' : 'Voice preview needs the GPU worker'}
              >
                {previewing ? 'Previewing…' : '▶ Preview voice'}
              </button>
            </div>
            <div className="voice-input-row">
              <input
                id="persona-voice"
                type="file"
                accept="audio/wav,audio/webm,audio/mpeg,audio/ogg,audio/mp4,audio/aac,audio/flac"
                onChange={handleVoiceFile}
              />
              <VoiceRecorder
                onRecorded={(blob, filename) => setVoice(blob, filename)}
                disabled={submitting}
              />
            </div>
            {voicePreview && (
              <audio className="voice-preview-audio" controls src={voicePreview} aria-label="Recorded voice sample preview" />
            )}
            <p className="field-hint">
              10–20 seconds of clear speech — record here or upload a file. Cloned locally on the GPU
              worker; the sample and consent record stay on this machine. Leave empty to use the
              preset voice.
            </p>
            <label className="consent-label">
              <input
                type="checkbox"
                checked={voiceConsent}
                disabled={!voiceFile}
                onChange={(event) => setVoiceConsent(event.target.checked)}
              />
              <span>
                I confirm this is my own voice or I have explicit permission to clone it; the
                sample is never used to train models.
                <br />
                我确认本人为声音所有者或已获得明确授权，同意将该声音用于克隆与语音合成，且不会用于模型训练。
              </span>
            </label>
          </div>
        </div>

        <div className="field-grid">
          <label className="field">
            <span className="field-label">Name</span>
            <input
              ref={firstFieldRef}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={60}
              placeholder="e.g. Iris"
              required
            />
          </label>
          <label className="field">
            <span className="field-label">Language</span>
            <input
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              maxLength={16}
              placeholder="auto, en, ru, zh…"
            />
          </label>
        </div>

        <div className="field-grid">
          <label className="field">
            <span className="field-label">Tagline</span>
            <input
              value={tagline}
              onChange={(event) => setTagline(event.target.value)}
              maxLength={120}
              placeholder="Short description"
            />
          </label>
          {voices.length > 0 && (
            <label className="field">
              <span className="field-label">Default voice</span>
              <select value={voiceId} onChange={(event) => setVoiceId(event.target.value)}>
                {voices.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="field">
          <span className="field-label">What should this persona help with?</span>
          <div className="mode-choices" role="radiogroup" aria-label="Persona type">
            {modes.map((item) => (
              <label
                key={item.id}
                className={`mode-choice ${mode === item.id ? 'is-selected' : ''}`}
              >
                <input
                  type="radio"
                  name="persona-mode"
                  value={item.id}
                  checked={mode === item.id}
                  onChange={() => setMode(item.id)}
                />
                <span className="mode-choice-copy">
                  <span className="mode-choice-title">{item.label}</span>
                  <span className="mode-choice-desc">{item.description}</span>
                </span>
              </label>
            ))}
          </div>
        </div>

        <label className="field">
          <span className="field-label">Personality & instructions</span>
          <textarea
            value={systemPrompt}
            onChange={(event) => setSystemPrompt(event.target.value)}
            rows={4}
            maxLength={4000}
            placeholder="How does this persona speak, what do they care about, what should they avoid?"
          />
        </label>

        {formError && (
          <p className="form-error" role="alert">
            {formError}
          </p>
        )}

        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" className="primary-button" disabled={submitting}>
            {submitting ? 'Creating…' : 'Create persona'}
          </button>
        </div>
    </Modal>
  );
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

interface PersonaEditorModalProps {
  persona: Persona;
  modes: Meta['modes'];
  voices: VoiceOption[];
  defaultVoiceId: string;
  ttsReady: boolean;
  autoMemory: boolean;
  memoryProposals: boolean;
  focusSection?: 'knowledge' | null;
  onClose: () => void;
  onUpdated: (persona: Persona) => void;
  onDeleted: (personaId: string) => void;
}

function PersonaEditorModal({
  persona,
  modes,
  voices,
  defaultVoiceId,
  ttsReady,
  autoMemory,
  memoryProposals,
  focusSection = null,
  onClose,
  onUpdated,
  onDeleted,
}: PersonaEditorModalProps) {
  const knowledgeSectionRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusSection !== 'knowledge') return undefined;
    const timer = window.setTimeout(() => {
      const section = knowledgeSectionRef.current;
      section?.scrollIntoView({ block: 'start' });
      section?.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [focusSection]);
  const fallbackVoice =
    defaultVoiceId && defaultVoiceId !== 'default' ? defaultVoiceId : voices[0]?.id ?? 'default';
  const [name, setName] = useState(persona.name);
  const [tagline, setTagline] = useState(persona.tagline);
  const [mode, setMode] = useState<ModeName>(persona.mode);
  const [language, setLanguage] = useState(persona.language);
  const [systemPrompt, setSystemPrompt] = useState(persona.system_prompt);
  const [voiceId, setVoiceId] = useState(
    persona.voice_id && persona.voice_id !== 'custom' ? persona.voice_id : fallbackVoice,
  );
  const [photoSource, setPhotoSource] = useState<File | null>(null);
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [cropSquare, setCropSquare] = useState(true);
  const [voiceFile, setVoiceFile] = useState<Blob | null>(null);
  const [voiceName, setVoiceName] = useState('voice-sample.webm');
  const [voicePreview, setVoicePreview] = useState<string | null>(null);
  const [voiceConsent, setVoiceConsent] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [candidates, setCandidates] = useState<MemoryCandidate[]>([]);
  const [candidateBusy, setCandidateBusy] = useState<string | null>(null);
  const [editingCandidateId, setEditingCandidateId] = useState<string | null>(null);
  const [editingCandidateContent, setEditingCandidateContent] = useState('');
  const [newMemory, setNewMemory] = useState('');
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [memoryError, setMemoryError] = useState<string | null>(null);
  const [editingMemoryId, setEditingMemoryId] = useState<string | null>(null);
  const [editingMemoryContent, setEditingMemoryContent] = useState('');
  const [clearingMemories, setClearingMemories] = useState(false);
  const [confirmClearMemories, setConfirmClearMemories] = useState(false);
  const [knowledgeEnabled, setKnowledgeEnabled] = useState(Boolean(persona.knowledge_enabled));
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDocument[]>([]);
  const [knowledgeStatus, setKnowledgeStatus] = useState<{
    configured: boolean;
    model: string;
    provider: string;
  } | null>(null);
  const [knowledgeFile, setKnowledgeFile] = useState<File | null>(null);
  const [knowledgeInputKey, setKnowledgeInputKey] = useState(0);
  const [knowledgeBusy, setKnowledgeBusy] = useState(false);
  const [knowledgeError, setKnowledgeError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [removingVoice, setRemovingVoice] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latestPhotoRef = useRef<string | null>(null);
  const latestVoiceRef = useRef<string | null>(null);
  latestPhotoRef.current = photo?.previewUrl ?? null;
  latestVoiceRef.current = voicePreview;

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (latestPhotoRef.current) URL.revokeObjectURL(latestPhotoRef.current);
      if (latestVoiceRef.current) URL.revokeObjectURL(latestVoiceRef.current);
    };
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    api
      .memories(persona.id)
      .then((items) => {
        if (!cancelled) setMemories(items);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) setMemoryError(errorMessage(loadError));
      });
    if (memoryProposals) {
      api
        .memoryCandidates(persona.id)
        .then((items) => {
          if (!cancelled) setCandidates(items);
        })
        .catch((loadError: unknown) => {
          if (!cancelled) setMemoryError(errorMessage(loadError));
        });
    }
    api
      .knowledgeDocuments(persona.id)
      .then((items) => {
        if (!cancelled) setKnowledgeDocs(items);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) setKnowledgeError(errorMessage(loadError));
      });
    api
      .knowledgeStatus()
      .then((status) => {
        if (!cancelled) setKnowledgeStatus(status);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [persona.id, memoryProposals]);

  async function applyPhoto(file: File, crop: boolean) {
    setPhotoBusy(true);
    setError(null);
    try {
      const prepared = await preparePhoto(file, crop);
      setPhoto((previous) => {
        if (previous) URL.revokeObjectURL(previous.previewUrl);
        return prepared;
      });
    } catch (photoError) {
      setPhoto((previous) => {
        if (previous) URL.revokeObjectURL(previous.previewUrl);
        return null;
      });
      setPhotoSource(null);
      setError(errorMessage(photoError));
    } finally {
      setPhotoBusy(false);
    }
  }

  function handlePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setPhotoSource(file);
    if (file) void applyPhoto(file, cropSquare);
  }

  function handleCropChange(checked: boolean) {
    setCropSquare(checked);
    if (photoSource) void applyPhoto(photoSource, checked);
  }

  function setVoice(blob: Blob | null, filename = 'voice-sample.webm') {
    setVoiceFile(blob);
    setVoiceName(filename);
    setVoicePreview((previous) => {
      if (previous) URL.revokeObjectURL(previous);
      return blob ? URL.createObjectURL(blob) : null;
    });
    if (!blob) setVoiceConsent(false);
  }

  function handleVoiceFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    if (file) setVoice(file, file.name);
    else setVoice(null);
  }

  async function previewVoice() {
    if (!ttsReady || previewing) return;
    setPreviewing(true);
    setError(null);
    try {
      const previewText = 'Hello! This is how I sound.';
      const previewLanguage =
        language.trim() && language.trim() !== 'auto' ? speechLanguage(previewText, language) : 'en';
      const blob = await api.synthesize(
        previewText,
        previewLanguage,
        persona.id,
        persona.voice_ready ? undefined : voiceId === 'default' ? undefined : voiceId,
      );
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      audio.onerror = () => URL.revokeObjectURL(url);
      await audio.play();
    } catch (previewError) {
      setError(errorMessage(previewError));
    } finally {
      setPreviewing(false);
    }
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Give your persona a name first.');
      return;
    }
    if (voiceFile && !voiceConsent) {
      setError('Confirm that you have permission to clone this voice sample.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      let updated = await api.updatePersona(persona.id, {
        name: trimmedName,
        tagline: tagline.trim(),
        mode,
        language: language.trim() || 'auto',
        system_prompt: systemPrompt.trim(),
        voice_id: voiceId === 'default' ? '' : voiceId,
        knowledge_enabled: knowledgeEnabled,
      });
      if (photo) updated = await api.uploadPersonaPhoto(persona.id, photo.blob, photo.filename);
      if (voiceFile) {
        updated = await api.uploadPersonaVoice(persona.id, voiceFile, voiceConsent, voiceName);
      }
      onUpdated(updated);
      onClose();
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  async function removeVoice() {
    setRemovingVoice(true);
    setError(null);
    try {
      await api.deletePersonaVoice(persona.id);
      const refreshed = await api.persona(persona.id);
      setVoice(null);
      setVoiceConsent(false);
      setVoiceId(fallbackVoice);
      onUpdated(refreshed);
    } catch (removeError) {
      setError(errorMessage(removeError));
    } finally {
      setRemovingVoice(false);
    }
  }

  async function handleDelete() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await api.deletePersona(persona.id);
      onDeleted(persona.id);
      onClose();
    } catch (deleteError) {
      setError(errorMessage(deleteError));
    } finally {
      setDeleting(false);
    }
  }

  async function addMemory() {
    const content = newMemory.trim();
    if (!content || memoryBusy) return;
    setMemoryBusy(true);
    setMemoryError(null);
    try {
      const created = await api.addMemory(persona.id, content);
      setMemories((previous) => [...previous, created]);
      setNewMemory('');
    } catch (addError) {
      setMemoryError(errorMessage(addError));
    } finally {
      setMemoryBusy(false);
    }
  }

  async function removeMemory(memoryId: string) {
    setMemoryError(null);
    try {
      await api.deleteMemory(persona.id, memoryId);
      setMemories((previous) => previous.filter((memory) => memory.id !== memoryId));
      if (editingMemoryId === memoryId) setEditingMemoryId(null);
    } catch (removeError) {
      setMemoryError(errorMessage(removeError));
    }
  }

  function startEditMemory(memory: Memory) {
    setMemoryError(null);
    setEditingMemoryId(memory.id);
    setEditingMemoryContent(memory.content);
  }

  async function saveMemoryEdit(memoryId: string) {
    const content = editingMemoryContent.trim();
    if (!content || memoryBusy) return;
    setMemoryBusy(true);
    setMemoryError(null);
    try {
      const updated = await api.updateMemory(persona.id, memoryId, content);
      setMemories((previous) =>
        previous.map((memory) =>
          memory.id === memoryId
            ? { ...memory, ...updated, source_type: memory.source_type, source_quote: memory.source_quote }
            : memory,
        ),
      );
      setEditingMemoryId(null);
      setEditingMemoryContent('');
    } catch (editError) {
      setMemoryError(errorMessage(editError));
    } finally {
      setMemoryBusy(false);
    }
  }

  async function forgetAllMemories() {
    if (clearingMemories) return;
    if (!confirmClearMemories) {
      setConfirmClearMemories(true);
      return;
    }
    setClearingMemories(true);
    setMemoryError(null);
    try {
      await api.clearMemories(persona.id);
      setMemories([]);
      setCandidates([]);
      setEditingMemoryId(null);
      setEditingCandidateId(null);
      setConfirmClearMemories(false);
    } catch (clearError) {
      setMemoryError(errorMessage(clearError));
    } finally {
      setClearingMemories(false);
    }
  }

  async function acceptCandidate(candidate: MemoryCandidate, edited = false) {
    if (candidateBusy || memoryBusy) return;
    const content = edited ? editingCandidateContent.trim() : undefined;
    if (edited && !content) {
      setMemoryError('Memory cannot be empty.');
      return;
    }
    setCandidateBusy(candidate.id);
    setMemoryError(null);
    try {
      const created = await api.acceptMemoryCandidate(persona.id, candidate.id, content);
      setMemories((previous) =>
        previous.some((memory) => memory.id === created.id) ? previous : [...previous, created],
      );
      setCandidates((previous) => previous.filter((item) => item.id !== candidate.id));
      if (editingCandidateId === candidate.id) {
        setEditingCandidateId(null);
        setEditingCandidateContent('');
      }
    } catch (acceptError) {
      setMemoryError(errorMessage(acceptError));
    } finally {
      setCandidateBusy(null);
    }
  }

  async function dismissCandidate(candidate: MemoryCandidate) {
    if (candidateBusy || memoryBusy) return;
    setCandidateBusy(candidate.id);
    setMemoryError(null);
    try {
      await api.dismissMemoryCandidate(persona.id, candidate.id);
      setCandidates((previous) => previous.filter((item) => item.id !== candidate.id));
      if (editingCandidateId === candidate.id) {
        setEditingCandidateId(null);
        setEditingCandidateContent('');
      }
    } catch (dismissError) {
      setMemoryError(errorMessage(dismissError));
    } finally {
      setCandidateBusy(null);
    }
  }

  function startEditCandidate(candidate: MemoryCandidate) {
    setMemoryError(null);
    setEditingCandidateId(candidate.id);
    setEditingCandidateContent(candidate.content);
  }

  async function uploadKnowledgeDocument() {
    if (!knowledgeFile || knowledgeBusy) return;
    setKnowledgeBusy(true);
    setKnowledgeError(null);
    try {
      const document = await api.uploadKnowledgeDocument(persona.id, knowledgeFile);
      setKnowledgeDocs((previous) => [document, ...previous]);
      setKnowledgeFile(null);
      setKnowledgeInputKey((previous) => previous + 1);
    } catch (uploadError) {
      setKnowledgeError(errorMessage(uploadError));
    } finally {
      setKnowledgeBusy(false);
    }
  }

  async function removeKnowledgeDocument(documentId: string) {
    if (knowledgeBusy) return;
    setKnowledgeBusy(true);
    setKnowledgeError(null);
    try {
      await api.deleteKnowledgeDocument(persona.id, documentId);
      setKnowledgeDocs((previous) => previous.filter((item) => item.id !== documentId));
    } catch (removeError) {
      setKnowledgeError(errorMessage(removeError));
    } finally {
      setKnowledgeBusy(false);
    }
  }

  async function exportCard() {
    setError(null);
    try {
      const { blob, filename } = await api.exportPersona(persona.id);
      downloadBlob(blob, filename);
    } catch (exportError) {
      setError(errorMessage(exportError));
    }
  }

  return (
    <Modal
      titleId="edit-persona-title"
      className="persona-editor"
      onClose={onClose}
      as="form"
      onSubmit={handleSave}
    >
        <div className="modal-head">
          <div>
            <p className="eyebrow">Persona studio</p>
            <h2 id="edit-persona-title">Edit {persona.name}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="modal-photo-row">
          <div className="photo-preview">
            {photo ? (
              <img src={photo.previewUrl} alt="New persona portrait preview" />
            ) : persona.photo_url ? (
              <img src={persona.photo_url} alt={`${persona.name} portrait`} />
            ) : (
              <span>{photoBusy ? '…' : initials(name)}</span>
            )}
          </div>
          <div className="photo-copy">
            <label className="field-label" htmlFor="edit-persona-photo">
              {persona.photo_url ? 'Replace photo' : 'Photo'} <span className="optional">optional</span>
            </label>
            <input
              id="edit-persona-photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhoto}
            />
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={cropSquare}
                onChange={(event) => handleCropChange(event.target.checked)}
              />
              <span>Crop to a square in the browser (recommended)</span>
            </label>
            <p className="field-hint">
              JPEG, PNG or WebP up to 8 MB and at least 200×200 px.{' '}
              {photo
                ? `${photo.width}×${photo.height}${photo.cropped ? ' · cropped square' : ' · original'}. `
                : ''}
              A photo enables lip-synced video replies.
            </p>
          </div>
        </div>

        <div className="field-grid">
          <label className="field">
            <span className="field-label">Name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={60}
              required
            />
          </label>
          <label className="field">
            <span className="field-label">Language</span>
            <input
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              maxLength={16}
            />
          </label>
        </div>

        <div className="field-grid">
          <label className="field">
            <span className="field-label">Tagline</span>
            <input
              value={tagline}
              onChange={(event) => setTagline(event.target.value)}
              maxLength={120}
            />
          </label>
          {voices.length > 0 && !persona.voice_ready && (
            <label className="field">
              <span className="field-label">Preset voice</span>
              <select value={voiceId} onChange={(event) => setVoiceId(event.target.value)}>
                {voices.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="field">
          <span className="field-label">What should this persona help with?</span>
          <div className="mode-choices" role="radiogroup" aria-label="Persona type">
            {modes.map((item) => (
              <label
                key={item.id}
                className={`mode-choice ${mode === item.id ? 'is-selected' : ''}`}
              >
                <input
                  type="radio"
                  name="edit-persona-mode"
                  value={item.id}
                  checked={mode === item.id}
                  onChange={() => setMode(item.id)}
                />
                <span className="mode-choice-copy">
                  <span className="mode-choice-title">{item.label}</span>
                  <span className="mode-choice-desc">{item.description}</span>
                </span>
              </label>
            ))}
          </div>
        </div>

        <label className="field">
          <span className="field-label">Personality & instructions</span>
          <textarea
            value={systemPrompt}
            onChange={(event) => setSystemPrompt(event.target.value)}
            rows={4}
            maxLength={4000}
          />
        </label>

        <div className="modal-voice-row">
          <div className="voice-copy">
            <div className="voice-row-head">
              <label className="field-label" htmlFor="edit-persona-voice">
                {persona.voice_ready ? 'Replace custom voice' : 'Custom voice sample'}{' '}
                <span className="optional">optional</span>
              </label>
              <div className="voice-head-actions">
                <button
                  type="button"
                  className="text-button"
                  onClick={() => void previewVoice()}
                  disabled={previewing || saving || !ttsReady}
                  title={ttsReady ? 'Hear this persona’s current voice' : 'Voice preview needs the GPU worker'}
                >
                  {previewing ? 'Previewing…' : '▶ Preview voice'}
                </button>
                {persona.voice_ready && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => void removeVoice()}
                    disabled={removingVoice || saving}
                  >
                    {removingVoice ? 'Removing…' : 'Remove custom voice'}
                  </button>
                )}
              </div>
            </div>
            <div className="voice-input-row">
              <input
                id="edit-persona-voice"
                type="file"
                accept="audio/wav,audio/webm,audio/mpeg,audio/ogg,audio/mp4,audio/aac,audio/flac"
                onChange={handleVoiceFile}
              />
              <VoiceRecorder
                onRecorded={(blob, filename) => setVoice(blob, filename)}
                disabled={saving}
              />
            </div>
            {voicePreview && (
              <audio className="voice-preview-audio" controls src={voicePreview} aria-label="Recorded voice sample preview" />
            )}
            <p className="field-hint">
              10–20 seconds of clear speech — record here or upload a file. Cloned locally on the GPU
              worker; the sample and consent record stay on this machine.
            </p>
            <label className="consent-label">
              <input
                type="checkbox"
                checked={voiceConsent}
                disabled={!voiceFile}
                onChange={(event) => setVoiceConsent(event.target.checked)}
              />
              <span>
                I confirm this is my own voice or I have explicit permission to clone it; the
                sample is never used to train models.
                <br />
                我确认本人为声音所有者或已获得明确授权，同意将该声音用于克隆与语音合成，且不会用于模型训练。
              </span>
            </label>
          </div>
        </div>

        <div className="field memory-section">
          <span className="field-label">Memory notes</span>
          <p className="field-hint">
            Notes here are always included when {persona.name} replies. Each note shows where it
            came from — you can edit or delete any note, or forget all memories below.{' '}
            {autoMemory
              ? memoryProposals
                ? 'For companions and coaches, new facts from chats are proposed below for review — accept, edit or forget them before they are saved.'
                : 'For companions and coaches, new facts can also be added automatically from chats.'
              : 'Automatic memory extraction is turned off on this server.'}
          </p>
          {candidates.length > 0 && (
            <div
              className="memory-candidates"
              role="group"
              aria-label="Proposed memories awaiting review"
            >
              <div className="memory-candidates-head">
                <span className="field-label">Proposed from chats</span>
                <span className="note-meta">
                  {candidates.length} awaiting review · not saved until you accept
                </span>
              </div>
              <ul className="memory-list candidate-list">
                {candidates.map((candidate) => (
                  <li
                    key={candidate.id}
                    className="memory-item memory-item-rich memory-candidate"
                  >
                    {editingCandidateId === candidate.id ? (
                      <div className="memory-edit">
                        <textarea
                          value={editingCandidateContent}
                          onChange={(event) => setEditingCandidateContent(event.target.value)}
                          rows={2}
                          maxLength={1000}
                          aria-label={`Edit proposed memory: ${candidate.content}`}
                        />
                        <div className="memory-edit-actions">
                          <button
                            type="button"
                            className="ghost-button small-button"
                            onClick={() => void acceptCandidate(candidate, true)}
                            disabled={
                              candidateBusy !== null ||
                              memoryBusy ||
                              !editingCandidateContent.trim()
                            }
                          >
                            {candidateBusy === candidate.id ? 'Saving…' : 'Accept edited'}
                          </button>
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => {
                              setEditingCandidateId(null);
                              setEditingCandidateContent('');
                            }}
                            disabled={candidateBusy !== null || memoryBusy}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="memory-copy">
                          <span>{candidate.content}</span>
                          <span className="memory-provenance">
                            Proposed from chat · {formatTime(candidate.created_at)}
                            {candidate.source_quote ? ` — “${candidate.source_quote}”` : ''}
                          </span>
                        </div>
                        <div className="memory-actions candidate-actions">
                          <button
                            type="button"
                            className="ghost-button small-button"
                            onClick={() => void acceptCandidate(candidate)}
                            disabled={candidateBusy !== null || memoryBusy}
                            title="Save this proposed fact to memory"
                          >
                            {candidateBusy === candidate.id ? 'Saving…' : 'Accept'}
                          </button>
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => startEditCandidate(candidate)}
                            disabled={candidateBusy !== null || memoryBusy}
                            title="Edit before saving"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="text-button danger-text"
                            onClick={() => void dismissCandidate(candidate)}
                            disabled={candidateBusy !== null || memoryBusy}
                            title="Forget this proposal without saving it"
                          >
                            Forget
                          </button>
                        </div>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {memories.length > 0 ? (
            <>
              <ul className="memory-list">
                {memories.map((memory) => (
                  <li key={memory.id} className="memory-item memory-item-rich">
                    {editingMemoryId === memory.id ? (
                      <div className="memory-edit">
                        <textarea
                          value={editingMemoryContent}
                          onChange={(event) => setEditingMemoryContent(event.target.value)}
                          rows={2}
                          maxLength={1000}
                          aria-label={`Edit memory: ${memory.content}`}
                        />
                        <div className="memory-edit-actions">
                          <button
                            type="button"
                            className="ghost-button small-button"
                            onClick={() => void saveMemoryEdit(memory.id)}
                            disabled={memoryBusy || !editingMemoryContent.trim()}
                          >
                            {memoryBusy ? 'Saving…' : 'Save'}
                          </button>
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => setEditingMemoryId(null)}
                            disabled={memoryBusy}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="memory-copy">
                          <span>{memory.content}</span>
                          <span className="memory-provenance">
                            {memory.source_type === 'auto'
                              ? `Learned from chat · ${formatTime(memory.created_at)}`
                              : memory.source_type === 'chat'
                                ? `Saved from chat · ${formatTime(memory.created_at)}`
                                : `Added by you · ${formatTime(memory.created_at)}`}
                            {memory.source_quote ? ` — “${memory.source_quote}”` : ''}
                          </span>
                        </div>
                        <div className="memory-actions">
                          <button
                            type="button"
                            className="icon-button memory-edit-button"
                            onClick={() => startEditMemory(memory)}
                            aria-label={`Edit memory: ${memory.content}`}
                            title="Edit memory"
                          >
                            ✎
                          </button>
                          <button
                            type="button"
                            className="icon-button memory-delete"
                            onClick={() => void removeMemory(memory.id)}
                            aria-label={`Delete memory: ${memory.content}`}
                            title="Delete memory"
                          >
                            <Icon name="close" size={18} />
                          </button>
                        </div>
                      </>
                    )}
                  </li>
                ))}
              </ul>
              <div className="memory-footer-actions">
                <button
                  type="button"
                  className={`text-button danger-text ${confirmClearMemories ? 'is-confirming' : ''}`}
                  onClick={() => void forgetAllMemories()}
                  disabled={clearingMemories || saving}
                >
                  {clearingMemories
                    ? 'Forgetting…'
                    : confirmClearMemories
                      ? 'Confirm: forget all memories'
                      : 'Forget all memories'}
                </button>
                {confirmClearMemories && !clearingMemories && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setConfirmClearMemories(false)}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </>
          ) : (
            <p className="field-hint">No memory notes yet.</p>
          )}
          <div className="memory-form">
            <input
              value={newMemory}
              onChange={(event) => setNewMemory(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void addMemory();
                }
              }}
              maxLength={1000}
              placeholder="e.g. Prefers short answers and morning reminders"
            />
            <button
              type="button"
              className="ghost-button"
              onClick={() => void addMemory()}
              disabled={memoryBusy || !newMemory.trim()}
            >
              {memoryBusy ? 'Adding…' : 'Add note'}
            </button>
          </div>
          {memoryError && (
            <p className="form-error" role="alert">
              {memoryError}
            </p>
          )}
        </div>

        <div className="field knowledge-section" ref={knowledgeSectionRef}>
          <span className="field-label">Knowledge documents</span>
          <p className="field-hint">
            Upload local reference files (TXT, Markdown, PDF or PPTX, up to 10 MB). They are
            indexed on this machine and only used when you opt in; relevant excerpts are added
            to replies with file-name citations and screened for prompt injection.
          </p>
          {knowledgeStatus && (
            <span className="field-hint">
              {knowledgeStatus.configured
                ? 'Search: local semantic search is on.'
                : 'Search: keyword search on this machine.'}
            </span>
          )}
          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={knowledgeEnabled}
              onChange={(event) => setKnowledgeEnabled(event.target.checked)}
              disabled={saving}
            />
            <span>Use these documents when {persona.name} replies (saved with Save changes)</span>
          </label>
          <div className="knowledge-upload-row">
            <input
              key={knowledgeInputKey}
              type="file"
              accept=".txt,.md,.markdown,.pdf,.pptx,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation"
              onChange={(event) => setKnowledgeFile(event.target.files?.[0] ?? null)}
              disabled={knowledgeBusy || saving}
              aria-label="Knowledge document file"
            />
            <button
              type="button"
              className="ghost-button small-button"
              onClick={() => void uploadKnowledgeDocument()}
              disabled={!knowledgeFile || knowledgeBusy || saving}
            >
              {knowledgeBusy ? 'Indexing…' : 'Add document'}
            </button>
          </div>
          {knowledgeError && (
            <p className="form-error" role="alert">
              {knowledgeError}
            </p>
          )}
          {knowledgeDocs.length > 0 ? (
            <ul className="knowledge-list">
              {knowledgeDocs.map((document) => (
                <li key={document.id} className="knowledge-item">
                  <div className="memory-copy">
                    <span>{document.title}</span>
                    <span className="memory-provenance">
                      {document.filename} · {document.kind} · {document.chunk_count} chunk
                      {document.chunk_count === 1 ? '' : 's'} · {formatTime(document.created_at)}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="text-button danger-text"
                    onClick={() => void removeKnowledgeDocument(document.id)}
                    disabled={knowledgeBusy}
                    aria-label={`Delete knowledge document: ${document.title}`}
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="field-hint">No knowledge documents yet.</p>
          )}
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="modal-actions editor-actions">
          <button
            type="button"
            className={`danger-button ${confirmDelete ? 'is-confirming' : ''}`}
            onClick={() => void handleDelete()}
            disabled={saving || deleting}
          >
            {deleting ? 'Deleting…' : confirmDelete ? 'Confirm delete persona' : 'Delete persona'}
          </button>
          <button
            type="button"
            className="ghost-button"
            onClick={() => void exportCard()}
            disabled={saving || deleting}
            title="Download a portable persona card with instructions and memories (no photo or voice sample)"
          >
            Export card
          </button>
          <span className="actions-spacer" />
          <button type="button" className="ghost-button" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="primary-button" disabled={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
    </Modal>
  );
}

interface PresenterModalProps {
  persona: Persona;
  voices: VoiceOption[];
  initialVoiceId: string;
  initialText: string;
  renderAvailable: boolean;
  setupHint: string | null;
  initialTemplateId?: string | null;
  onClose: () => void;
}

const DUB_LANGUAGES: { code: string; label: string }[] = [
  { code: 'ru', label: 'Russian' },
  { code: 'en', label: 'English' },
  { code: 'zh', label: 'Chinese (Mandarin)' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'it', label: 'Italian' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'ar', label: 'Arabic' },
  { code: 'hi', label: 'Hindi' },
  { code: 'tr', label: 'Turkish' },
  { code: 'uk', label: 'Ukrainian' },
  { code: 'pl', label: 'Polish' },
  { code: 'nl', label: 'Dutch' },
  { code: 'vi', label: 'Vietnamese' },
  { code: 'th', label: 'Thai' },
  { code: 'id', label: 'Indonesian' },
];

function titleFromScript(script: string): string {
  const cleaned = script
    .replace(/[#*_`>\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = cleaned.split(' ').slice(0, 7).join(' ');
  return (words.length > 60 ? `${words.slice(0, 57)}…` : words) || 'Presenter clip';
}

export function PresenterModal({
  persona,
  voices,
  initialVoiceId,
  initialText,
  renderAvailable,
  setupHint,
  initialTemplateId = null,
  onClose,
}: PresenterModalProps) {
  const [script, setScript] = useState(initialText.slice(0, 2000));
  const [templateId, setTemplateId] = useState(
    findPresenterTemplate(initialTemplateId)?.id ?? 'custom',
  );
  const [voiceId, setVoiceId] = useState(initialVoiceId);
  const [styles, setStyles] = useState<PresenterStyle[]>([]);
  const [styleId, setStyleId] = useState('neutral');
  const [brandEnabled, setBrandEnabled] = useState(false);
  const [brandName, setBrandName] = useState('');
  const [brandTagline, setBrandTagline] = useState('');
  const [brandAccent, setBrandAccent] = useState('#8FE3C8');
  const [brandOverlayReady, setBrandOverlayReady] = useState(false);
  const [brandSaving, setBrandSaving] = useState(false);
  const [brandSaved, setBrandSaved] = useState(false);
  const [jobs, setJobs] = useState<RenderJob[]>([]);
  const [savedScripts, setSavedScripts] = useState<PresenterScript[]>([]);
  const [savingScript, setSavingScript] = useState(false);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);
  const [queueBusy, setQueueBusy] = useState(false);
  const [shareJobId, setShareJobId] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [polishing, setPolishing] = useState(false);
  const [dubLanguage, setDubLanguage] = useState('ru');
  const [glossary, setGlossary] = useState('');
  const [translating, setTranslating] = useState(false);
  const [sourceInput, setSourceInput] = useState('');
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioBusy, setAudioBusy] = useState(false);
  const [segments, setSegments] = useState<string[] | null>(null);
  const [segmentEstimates, setSegmentEstimates] = useState<number[]>([]);
  const [segmentsBusy, setSegmentsBusy] = useState<'load' | 'translate' | null>(null);
  const [previewingSegment, setPreviewingSegment] = useState<number | null>(null);
  const [aspect, setAspect] = useState<'original' | '16:9' | '9:16'>(
    findPresenterTemplate(initialTemplateId)?.aspect ?? 'original',
  );
  const [captions, setCaptions] = useState<'none' | 'burned'>(
    findPresenterTemplate(initialTemplateId)?.captions ?? 'none',
  );
  const [sourcing, setSourcing] = useState(false);
  const [scriptLanguage, setScriptLanguage] = useState<string | null>(null);
  const [subtitleBusy, setSubtitleBusy] = useState<'srt' | 'vtt' | null>(null);
  const [exportPackBusy, setExportPackBusy] = useState(false);
  const [jobSubtitleBusy, setJobSubtitleBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const videoUrlRef = useRef<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState('');
  const [previewBusy, setPreviewBusy] = useState(false);
  const previewUrlRef = useRef<string | null>(null);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !shareJobId) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (videoUrlRef.current) {
        URL.revokeObjectURL(videoUrlRef.current);
        videoUrlRef.current = null;
      }
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, [onClose, shareJobId]);

  useEffect(() => {
    let cancelled = false;
    api
      .presenterStyles()
      .then((result) => {
        if (!cancelled) setStyles(result.styles);
      })
      .catch(() => undefined);
    api
      .presenterJobs(persona.id)
      .then((items) => {
        if (!cancelled) setJobs(items);
      })
      .catch(() => undefined);
    api
      .presenterScripts(persona.id)
      .then((items) => {
        if (!cancelled) setSavedScripts(items);
      })
      .catch(() => undefined);
    api
      .presenterBrand()
      .then((brand) => {
        if (cancelled) return;
        setBrandEnabled(brand.enabled);
        setBrandName(brand.brand_name);
        setBrandTagline(brand.tagline);
        setBrandAccent(brand.accent_color);
        setBrandOverlayReady(Boolean(brand.overlay_available));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [persona.id]);

  const activeJobs = jobs.some((job) => job.status === 'queued' || job.status === 'rendering');
  useEffect(() => {
    if (!activeJobs) return;
    const timer = window.setInterval(() => {
      api
        .presenterJobs(persona.id)
        .then(setJobs)
        .catch(() => undefined);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [activeJobs, persona.id]);

  const slug =
    persona.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'avatar';

  async function polishScript() {
    const brief = script.trim();
    if (!brief || polishing || generating) return;
    setPolishing(true);
    setError(null);
    try {
      const result = await api.draftPresenter(persona.id, brief, styleId);
      setScript(result.script.slice(0, 2000));
    } catch (draftError) {
      setError(errorMessage(draftError));
    } finally {
      setPolishing(false);
    }
  }

  async function draftFromSource() {
    const value = sourceInput.trim();
    if (!value || sourcing) return;
    setSourcing(true);
    setError(null);
    try {
      const source = /^https?:\/\//i.test(value) ? { url: value } : { text: value };
      const result = await api.presenterFromSource(persona.id, source, styleId);
      setScript(result.script.slice(0, 2000));
      setScriptLanguage(null);
      setSourceInput('');
    } catch (sourceError) {
      setError(errorMessage(sourceError));
    } finally {
      setSourcing(false);
    }
  }

  function handleSourceFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setSourceFile(file);
    setError(null);
  }

  async function draftFromFile() {
    if (!sourceFile || sourcing) return;
    setSourcing(true);
    setError(null);
    try {
      const result = await api.presenterFromFile(persona.id, sourceFile, styleId);
      setScript(result.script.slice(0, 2000));
      setScriptLanguage(null);
      setSourceFile(null);
    } catch (sourceError) {
      setError(errorMessage(sourceError));
    } finally {
      setSourcing(false);
    }
  }

  function handleAudioFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setAudioFile(file);
    setError(null);
  }

  async function transcribeAudio() {
    if (!audioFile || audioBusy) return;
    setAudioBusy(true);
    setError(null);
    try {
      const result = await api.presenterFromAudio(persona.id, audioFile, styleId, 'transcript');
      setScript(result.script.slice(0, 2000));
      setScriptLanguage(
        result.language && result.language !== 'auto' ? result.language : null,
      );
      setAudioFile(null);
    } catch (audioError) {
      setError(errorMessage(audioError));
    } finally {
      setAudioBusy(false);
    }
  }

  async function translateScript() {
    const text = script.trim();
    if (!text || translating || generating) return;
    setTranslating(true);
    setError(null);
    try {
      const result = await api.translatePresenter(persona.id, text, dubLanguage, glossary);
      setScript(result.text.slice(0, 2000));
      setScriptLanguage(result.target_language);
    } catch (translateError) {
      setError(errorMessage(translateError));
    } finally {
      setTranslating(false);
    }
  }

  async function generate() {
    const text = script.trim();
    if (!text || generating || !persona.photo_url) return;
    setGenerating(true);
    setError(null);
    try {
      const blob = await api.renderVideo(
        persona.id,
        text,
        scriptLanguage || speechLanguage(text, persona.language),
        persona.voice_ready ? undefined : voiceId,
        undefined,
        aspect,
        captions,
      );
      if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
      const url = URL.createObjectURL(blob);
      videoUrlRef.current = url;
      setVideoUrl(url);
    } catch (renderError) {
      setError(errorMessage(renderError));
    } finally {
      setGenerating(false);
    }
  }

  async function downloadSubtitles(format: 'srt' | 'vtt') {
    const text = script.trim();
    if (!text) return;
    setSubtitleBusy(format);
    setError(null);
    try {
      const body = await api.presenterSubtitles(text, format);
      downloadBlob(
        new Blob([body], {
          type: format === 'srt' ? 'application/x-subrip;charset=utf-8' : 'text/vtt;charset=utf-8',
        }),
        `${slug}-subtitles.${format}`,
      );
    } catch (subtitleError) {
      setError(errorMessage(subtitleError));
    } finally {
      setSubtitleBusy(null);
    }
  }

  async function addToQueue() {
    const raw = script.trim();
    if (!raw || queueBusy || !persona.photo_url) return;
    setQueueBusy(true);
    setError(null);
    try {
      const parts = raw
        .split(/\n\s*---\s*\n/)
        .map((part) => part.trim())
        .filter(Boolean)
        .slice(0, 10);
      const voiceForJob = persona.voice_ready ? 'default' : voiceId;
      if (parts.length <= 1) {
        const job = await api.createPresenterJob({
          persona_id: persona.id,
          title: titleFromScript(raw),
          script: raw,
          language: scriptLanguage || speechLanguage(raw, persona.language),
          voice_id: voiceForJob,
          style: styleId,
          aspect,
          captions,
        });
        setJobs((previous) => [job, ...previous.filter((item) => item.id !== job.id)]);
      } else {
        const created = await api.createPresenterBatch(
          persona.id,
          parts.map((part, index) => ({
            title: `${titleFromScript(part)} (${index + 1})`,
            script: part,
            language: scriptLanguage || speechLanguage(part, persona.language),
            voice_id: voiceForJob,
            aspect,
            captions,
          })),
        );
        setJobs((previous) => [...created, ...previous]);
      }
    } catch (queueError) {
      setError(errorMessage(queueError));
    } finally {
      setQueueBusy(false);
    }
  }

  async function removeJob(jobId: string) {
    setError(null);
    try {
      await api.deletePresenterJob(jobId);
      setJobs((previous) => previous.filter((item) => item.id !== jobId));
    } catch (removeError) {
      setError(errorMessage(removeError));
    }
  }

  async function retryJob(jobId: string) {
    if (retryingJobId) return;
    setRetryingJobId(jobId);
    setError(null);
    try {
      const retried = await api.retryPresenterJob(jobId);
      setJobs((previous) =>
        previous.map((item) => (item.id === retried.id ? retried : item)),
      );
    } catch (retryError) {
      setError(errorMessage(retryError));
    } finally {
      setRetryingJobId(null);
    }
  }

  async function saveScript() {
    const text = script.trim();
    if (!text || savingScript) return;
    setSavingScript(true);
    setError(null);
    try {
      const saved = await api.savePresenterScript({
        persona_id: persona.id,
        title: titleFromScript(text),
        script: text,
        style: styleId,
        language: scriptLanguage || speechLanguage(text, persona.language),
        voice_id: persona.voice_ready ? 'default' : voiceId,
      });
      setSavedScripts((previous) => [
        saved,
        ...previous.filter((item) => item.id !== saved.id),
      ]);
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSavingScript(false);
    }
  }

  function loadSavedScript(item: PresenterScript) {
    setScript(item.script.slice(0, 2000));
    setStyleId(styles.some((style) => style.id === item.style) ? item.style : 'neutral');
    setScriptLanguage(item.language && item.language !== 'auto' ? item.language : null);
    if (!persona.voice_ready && item.voice_id && item.voice_id !== 'default') {
      const knownVoice = voices.some((voice) => voice.id === item.voice_id);
      if (knownVoice) setVoiceId(item.voice_id);
    }
    setError(null);
  }

  async function deleteSavedScript(scriptId: string) {
    setError(null);
    try {
      await api.deletePresenterScript(scriptId);
      setSavedScripts((previous) => previous.filter((item) => item.id !== scriptId));
    } catch (deleteError) {
      setError(errorMessage(deleteError));
    }
  }

  async function downloadJobManifest(jobId: string) {
    setError(null);
    try {
      const manifest = await api.presenterJobProvenance(jobId);
      downloadBlob(
        new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' }),
        `${slug}-${jobId.slice(0, 6)}-provenance.json`,
      );
    } catch (manifestError) {
      setError(errorMessage(manifestError));
    }
  }

  async function downloadJobSubtitles(jobId: string, format: 'srt' | 'vtt') {
    if (jobSubtitleBusy) return;
    setJobSubtitleBusy(`${jobId}:${format}`);
    setError(null);
    try {
      const { blob, filename } = await api.presenterJobSubtitles(jobId, format);
      downloadBlob(blob, filename);
    } catch (subtitleError) {
      setError(errorMessage(subtitleError));
    } finally {
      setJobSubtitleBusy(null);
    }
  }

  async function exportPack() {
    const readyIds = jobs
      .filter((job) => job.status === 'ready' && job.video_url)
      .map((job) => job.id);
    if (readyIds.length === 0 || exportPackBusy) return;
    setExportPackBusy(true);
    setError(null);
    try {
      const { blob, filename } = await api.exportPresenterPack(readyIds);
      downloadBlob(blob, filename);
    } catch (packError) {
      setError(errorMessage(packError));
    } finally {
      setExportPackBusy(false);
    }
  }

  function clearPreview() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
    setPreviewText('');
  }

  async function runPreview(
    text: string,
    full = false,
    segmentIndex: number | null = null,
  ) {
    const raw = text.trim();
    if (!raw || previewBusy || generating || !persona.photo_url) return;
    setPreviewBusy(true);
    setPreviewingSegment(segmentIndex);
    setError(null);
    try {
      const result = await api.previewPresenter({
        persona_id: persona.id,
        script: raw,
        style: styleId,
        language: scriptLanguage || speechLanguage(raw, persona.language),
        voice_id: persona.voice_ready ? 'default' : voiceId,
        aspect,
        captions,
        full,
      });
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      const url = URL.createObjectURL(result.blob);
      previewUrlRef.current = url;
      setPreviewUrl(url);
      setPreviewText(result.previewText);
    } catch (previewError) {
      setError(errorMessage(previewError));
    } finally {
      setPreviewBusy(false);
      setPreviewingSegment(null);
    }
  }

  async function previewClip() {
    await runPreview(script);
  }

  async function openSegments() {
    const raw = script.trim();
    if (!raw || segmentsBusy) return;
    setSegmentsBusy('load');
    setError(null);
    try {
      const result = await api.presenterSegments(raw);
      setSegments(result.segments.map((item) => item.text));
      setSegmentEstimates(result.segments.map((item) => item.est_seconds));
    } catch (segmentError) {
      setError(errorMessage(segmentError));
    } finally {
      setSegmentsBusy(null);
    }
  }

  function updateSegment(index: number, value: string) {
    setSegments((previous) =>
      previous
        ? previous.map((item, itemIndex) => (itemIndex === index ? value : item))
        : previous,
    );
  }

  function applySegments() {
    if (!segments) return;
    const joined = segments
      .map((item) => item.trim())
      .filter(Boolean)
      .join(' ');
    if (joined) setScript(joined.slice(0, 2000));
    setSegments(null);
    setSegmentEstimates([]);
    setError(null);
  }

  async function translateSegments() {
    if (!segments || segmentsBusy) return;
    const cleaned = segments.map((item) => item.trim());
    if (cleaned.some((item) => !item)) {
      setError('Every segment needs some text before translating.');
      return;
    }
    setSegmentsBusy('translate');
    setError(null);
    try {
      const result = await api.translatePresenterSegments(
        persona.id,
        cleaned,
        dubLanguage,
        glossary,
      );
      setSegments(result.segments);
      setScriptLanguage(result.target_language);
    } catch (segmentError) {
      setError(errorMessage(segmentError));
    } finally {
      setSegmentsBusy(null);
    }
  }

  async function saveBrandKit() {
    if (brandSaving) return;
    setBrandSaving(true);
    setBrandSaved(false);
    setError(null);
    try {
      const updated = await api.updatePresenterBrand({
        enabled: brandEnabled,
        brand_name: brandName,
        tagline: brandTagline,
        accent_color: brandAccent,
      });
      setBrandEnabled(updated.enabled);
      setBrandName(updated.brand_name);
      setBrandTagline(updated.tagline);
      setBrandAccent(updated.accent_color);
      setBrandOverlayReady(Boolean(updated.overlay_available));
      setBrandSaved(true);
    } catch (brandError) {
      setError(errorMessage(brandError));
    } finally {
      setBrandSaving(false);
    }
  }

  const downloadName = `${slug}-presenter.mp4`;

  function chooseTemplate(template: (typeof PRESENTER_TEMPLATES)[number]) {
    const next = applyPresenterTemplate(template, script);
    setTemplateId(template.id);
    setAspect(next.aspect);
    setCaptions(next.captions);
    setStyleId(next.styleId);
    if (next.script !== script) setScript(next.script);
  }

  return (
    <Modal
      titleId="presenter-modal-title"
      className="presenter-modal"
      onClose={onClose}
    >
        <div className="modal-head">
          <div>
            <p className="eyebrow">Presenter studio</p>
            <h2 id="presenter-modal-title">Turn a script into a video</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <Icon name="close" size={18} />
          </button>
        </div>

        <p className="field-hint">
          {renderAvailable
            ? `${persona.name} appears with your photo and speaks this script with a lip-synced video. Rendering runs on the GPU worker and takes about 20–30 seconds per clip.`
            : `Draft, polish and save a script for ${persona.name} now. Add a photo and connect the video helper when you want to render clips.`}
        </p>

        <div className="presenter-templates" role="group" aria-label="Presenter templates">
          {PRESENTER_TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              className={`presenter-template ${templateId === template.id ? 'is-active' : ''}`}
              aria-pressed={templateId === template.id}
              onClick={() => chooseTemplate(template)}
            >
              <strong>{template.name}</strong>
              <span>{template.meta}</span>
            </button>
          ))}
        </div>

        {!renderAvailable && (
          <div className="presenter-setup-card" role="status">
            <strong>Video rendering isn&apos;t set up yet</strong>
            <p>
              {setupHint ??
                'You can still draft, polish and save scripts and download subtitles.'}
            </p>
            <a
              className="text-button"
              href="https://github.com/michaelatamuk/avatar#readme"
              target="_blank"
              rel="noreferrer"
            >
              Setup guide
            </a>
          </div>
        )}

        <div className="presenter-tools">
          <label className="field presenter-style-field">
            <span className="field-label">Script style</span>
            <select value={styleId} onChange={(event) => setStyleId(event.target.value)}>
              {(styles.length > 0
                ? styles
                : [{ id: 'neutral', name: 'Clear & natural', description: '' }]
              ).map((style) => (
                <option key={style.id} value={style.id}>
                  {style.name}
                </option>
              ))}
            </select>
          </label>
          {voices.length > 0 && !persona.voice_ready && (
            <label className="field presenter-style-field">
              <span className="field-label">Voice</span>
              <select value={voiceId} onChange={(event) => setVoiceId(event.target.value)}>
                {voices.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field presenter-style-field">
            <span className="field-label">Frame</span>
            <select
              value={aspect}
              onChange={(event) =>
                setAspect(event.target.value as 'original' | '16:9' | '9:16')
              }
            >
              <option value="original">Original photo framing</option>
              <option value="16:9">16:9 wide</option>
              <option value="9:16">9:16 vertical</option>
            </select>
          </label>
          <label className="field presenter-style-field">
            <span className="field-label">Captions</span>
            <select
              value={captions}
              onChange={(event) => setCaptions(event.target.value as 'none' | 'burned')}
            >
              <option value="none">No captions in video</option>
              <option value="burned">Burn captions into video</option>
            </select>
          </label>
        </div>

        <details className="presenter-disclosure">
          <summary>Brand kit</summary>
        <section className="presenter-brand" aria-label="Brand kit">
          <div className="presenter-queue-head">
            <span className="field-label">Brand kit</span>
            <span className="presenter-brand-actions">
              <span className="note-meta">
                {brandOverlayReady ? 'ffmpeg detected' : 'video badge needs ffmpeg on the server'}
              </span>
              <button
                type="button"
                className="text-button"
                onClick={() => void saveBrandKit()}
                disabled={brandSaving}
              >
                {brandSaving ? 'Saving…' : brandSaved ? 'Saved' : 'Save brand kit'}
              </button>
            </span>
          </div>
          <div className="presenter-brand-grid">
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={brandEnabled}
                onChange={(event) => {
                  setBrandEnabled(event.target.checked);
                  setBrandSaved(false);
                }}
              />
              <span>Brand badge</span>
            </label>
            <label className="field">
              <span className="field-label">Brand name</span>
              <input
                value={brandName}
                onChange={(event) => {
                  setBrandName(event.target.value);
                  setBrandSaved(false);
                }}
                maxLength={32}
                placeholder="Acme Studio"
              />
            </label>
            <label className="field">
              <span className="field-label">Tagline</span>
              <input
                value={brandTagline}
                onChange={(event) => {
                  setBrandTagline(event.target.value);
                  setBrandSaved(false);
                }}
                maxLength={48}
                placeholder="Stories that ship"
              />
            </label>
            <label className="field presenter-brand-color">
              <span className="field-label">Accent</span>
              <input
                type="color"
                value={
                  /^#[0-9a-fA-F]{6}$/.test(brandAccent) ? brandAccent.toLowerCase() : '#8fe3c8'
                }
                onChange={(event) => {
                  setBrandAccent(event.target.value.toUpperCase());
                  setBrandSaved(false);
                }}
              />
            </label>
          </div>
          <span className="field-hint">
            Optional top-left badge on new Presenter renders, previews and poster thumbnails. The
            AI-generated content label always stays visible.
          </span>
        </section>
        </details>

        <details className="presenter-disclosure">
          <summary>More options — import from a file, link or recording</summary>
        <div className="presenter-source-row" aria-label="Draft from a URL or notes">
          <label className="field">
            <span className="field-label">Draft from a public URL or notes</span>
            <input
              value={sourceInput}
              onChange={(event) => setSourceInput(event.target.value)}
              maxLength={6000}
              placeholder="https://example.com/article or paste notes — replaces the script below"
              disabled={sourcing || generating || translating}
            />
          </label>
          <button
            type="button"
            className="ghost-button"
            onClick={() => void draftFromSource()}
            disabled={!sourceInput.trim() || sourcing || generating || translating}
            title="Fetch a public HTML/plain-text page (private/local networks are blocked) or use pasted notes, then draft a speakable script. Source text is treated as untrusted."
          >
            {sourcing ? 'Reading source…' : 'Draft from source'}
          </button>
        </div>

        <div className="presenter-source-row presenter-file-row" aria-label="Draft from a PDF or PPTX">
          <label className="field">
            <span className="field-label">Draft from a PDF or PPTX</span>
            <input
              type="file"
              accept=".pdf,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation"
              onChange={handleSourceFile}
              disabled={sourcing || generating || translating}
            />
            <span className="field-hint">
              Text is extracted locally (scanned PDFs need OCR and are rejected); the source is
              treated as untrusted and only key points become the script.
            </span>
          </label>
          <button
            type="button"
            className="ghost-button"
            onClick={() => void draftFromFile()}
            disabled={!sourceFile || sourcing || generating || translating}
            title="Upload a text PDF or PPTX presentation (up to 10 MB), extract its text locally and draft a speakable script."
          >
            {sourcing ? 'Reading file…' : 'Draft from file'}
          </button>
        </div>

        <div className="presenter-source-row presenter-file-row" aria-label="Transcribe audio or video">
          <label className="field">
            <span className="field-label">Transcribe audio or video</span>
            <input
              type="file"
              accept=".wav,.mp3,.m4a,.ogg,.oga,.aac,.flac,.webm,audio/*,video/webm"
              onChange={handleAudioFile}
              disabled={audioBusy || sourcing || generating || translating}
            />
            <span className="field-hint">
              Upload a recording (WebM, WAV, MP3, M4A, OGG, AAC or FLAC, up to 25 MB). The local
              speech recognizer writes the transcript into the script so you can proofread,
              translate and dub it with the persona’s voice.
            </span>
          </label>
          <button
            type="button"
            className="ghost-button"
            onClick={() => void transcribeAudio()}
            disabled={!audioFile || audioBusy || sourcing || generating || translating}
            title="Transcribe an audio or video upload locally and use it as the Presenter script"
          >
            {audioBusy ? 'Transcribing…' : 'Transcribe'}
          </button>
        </div>
        </details>

        <div className="field">
          <div className="presenter-script-head">
            <label className="field-label" htmlFor="presenter-script">
              Script or brief
            </label>
            <button
              type="button"
              className="text-button"
              onClick={() => void polishScript()}
              disabled={polishing || generating || !script.trim()}
              title="Rewrite the text as a short, natural spoken script with the LLM"
            >
              {polishing ? 'Polishing…' : '✦ Polish with AI'}
            </button>
          </div>
          <textarea
            id="presenter-script"
            className="presenter-script"
            value={script}
            onChange={(event) => setScript(event.target.value)}
            rows={6}
            maxLength={2000}
            placeholder="Write what the persona should say, or a rough brief to polish with AI…"
          />
          <div className="presenter-script-foot">
            <span className="char-count">{script.length} / 2000</span>
            <div className="presenter-subtitle-row">
              <button
                type="button"
                className="text-button"
                onClick={() => void openSegments()}
                disabled={!script.trim() || segmentsBusy !== null}
                title="Split the script into segments to proofread, translate or preview one at a time"
              >
                {segmentsBusy === 'load' ? 'Splitting…' : 'Proofread segments'}
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => void downloadSubtitles('srt')}
                disabled={!script.trim() || subtitleBusy !== null}
                title="Download estimated SRT subtitles for this script"
              >
                {subtitleBusy === 'srt' ? 'Preparing…' : 'Download SRT'}
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => void downloadSubtitles('vtt')}
                disabled={!script.trim() || subtitleBusy !== null}
                title="Download estimated WebVTT subtitles for this script"
              >
                {subtitleBusy === 'vtt' ? 'Preparing…' : 'Download VTT'}
              </button>
            </div>
          </div>
        </div>

        {segments && (
          <section className="presenter-segments" aria-label="Script segments">
            <div className="presenter-queue-head">
              <span className="field-label">Script segments ({segments.length})</span>
              <div className="presenter-segment-actions">
                <button
                  type="button"
                  className="text-button"
                  onClick={() => void translateSegments()}
                  disabled={segmentsBusy !== null || previewBusy || generating}
                  title="Translate each segment with the selected language and glossary"
                >
                  {segmentsBusy === 'translate' ? 'Translating…' : 'Translate segments'}
                </button>
                <button
                  type="button"
                  className="primary-button small-primary"
                  onClick={applySegments}
                  disabled={segmentsBusy !== null}
                >
                  Apply to script
                </button>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setSegments(null);
                    setSegmentEstimates([]);
                  }}
                >
                  Close
                </button>
              </div>
            </div>
            <ul className="segment-list">
              {segments.map((segment, index) => (
                <li key={index} className="segment-row">
                  <span className="segment-index">{index + 1}</span>
                  <textarea
                    className="segment-input"
                    value={segment}
                    onChange={(event) => updateSegment(index, event.target.value)}
                    rows={2}
                    maxLength={1200}
                    aria-label={`Segment ${index + 1}`}
                  />
                  <div className="segment-side">
                    <span className="note-meta">
                      {segmentEstimates[index] !== undefined
                        ? `~${segmentEstimates[index].toFixed(1)}s`
                        : ''}
                    </span>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => void runPreview(segment, true, index)}
                      disabled={
                        !renderAvailable ||
                        previewBusy ||
                        generating ||
                        !segment.trim() ||
                        !persona.photo_url ||
                        segmentsBusy !== null
                      }
                      title="Re-render this segment as an inline preview with its full text"
                    >
                      {previewingSegment === index ? 'Rendering…' : 'Preview'}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <span className="field-hint">
              Edit any segment, translate all segments with the current language and glossary,
              preview a single segment, then apply the result back to the full script.
            </span>
          </section>
        )}

        <details className="presenter-disclosure">
          <summary>More options — translate or dub</summary>
        <div className="presenter-dub-row" aria-label="Translate or dub this script">
          <label className="field">
            <span className="field-label">Dub / translate into</span>
            <select
              value={dubLanguage}
              onChange={(event) => setDubLanguage(event.target.value)}
              disabled={translating || generating}
            >
              {DUB_LANGUAGES.map((language) => (
                <option key={language.code} value={language.code}>
                  {language.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Glossary (optional)</span>
            <input
              value={glossary}
              onChange={(event) => setGlossary(event.target.value)}
              maxLength={1000}
              placeholder="Avatar = Аватар; studio = студия"
              disabled={translating || generating}
            />
          </label>
          <button
            type="button"
            className="ghost-button"
            onClick={() => void translateScript()}
            disabled={translating || generating || polishing || !script.trim()}
            title="Translate the script into the selected language with the same voice for a dubbed clip"
          >
            {translating ? 'Translating…' : 'Translate script'}
          </button>
        </div>
        {scriptLanguage && (
          <p className="field-hint dub-language-note">
            Script language set to <strong>{scriptLanguage}</strong> by translation or
            transcription — rendering and queued clips will speak it in this language.{' '}
            <button
              type="button"
              className="text-button"
              onClick={() => setScriptLanguage(null)}
            >
              Use automatic language
            </button>
          </p>
        )}
        </details>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        {previewUrl && (
          <div className="presenter-result presenter-preview-result">
            <div className="presenter-result-head">
              <span className="field-label">3-second preview</span>
              {previewText && <span className="preview-excerpt">“{previewText}”</span>}
              <button type="button" className="text-button" onClick={clearPreview}>
                Clear
              </button>
            </div>
            <video
              className="presenter-video presenter-preview-video"
              src={previewUrl}
              controls
              autoPlay
              playsInline
              aria-label={`${persona.name} 3-second presenter preview`}
            />
          </div>
        )}

        {videoUrl && (
          <div className="presenter-result presenter-result-card" aria-label="Rendered clip">
            <p className="eyebrow">Clip ready</p>
            <video
              className="presenter-video"
              src={videoUrl}
              controls
              autoPlay
              playsInline
              aria-label={`${persona.name} presenter video`}
            />
            <div className="presenter-result-actions">
              <a className="download-link" href={videoUrl} download={downloadName}>
                Download MP4
              </a>
              <button
                type="button"
                className="text-button"
                onClick={() => void downloadSubtitles('srt')}
                disabled={!script.trim() || subtitleBusy !== null}
              >
                {subtitleBusy === 'srt' ? 'Preparing…' : 'Download SRT'}
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => void downloadSubtitles('vtt')}
                disabled={!script.trim() || subtitleBusy !== null}
              >
                {subtitleBusy === 'vtt' ? 'Preparing…' : 'Download VTT'}
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => void exportPack()}
                disabled={
                  exportPackBusy ||
                  !jobs.some((job) => job.status === 'ready' && job.video_url)
                }
                title="Export ready clips, subtitles, thumbnails and provenance as a ZIP"
              >
                {exportPackBusy ? 'Preparing pack…' : 'Export pack'}
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  const ready = jobs.find((job) => job.status === 'ready');
                  if (ready) setShareJobId(ready.id);
                }}
                disabled={!jobs.some((job) => job.status === 'ready')}
                title={
                  jobs.some((job) => job.status === 'ready')
                    ? 'Create a read-only share link'
                    : 'Queue the clip to get a sharable render link'
                }
              >
                Share
              </button>
              <a className="text-button" href="/verify" target="_blank" rel="noreferrer">
                Verify provenance
              </a>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setVideoUrl(null);
                  setPreviewUrl(null);
                  setPreviewText('');
                  setScript('');
                  setTemplateId('custom');
                }}
              >
                Make another like this
              </button>
            </div>
          </div>
        )}

        <section className="presenter-saved" aria-label="Saved scripts">
          <div className="presenter-queue-head">
            <span className="field-label">Saved scripts</span>
            <button
              type="button"
              className="ghost-button"
              onClick={() => void saveScript()}
              disabled={!script.trim() || savingScript}
              title="Save the current script, style and language to reuse later"
            >
              {savingScript ? 'Saving…' : '＋ Save script'}
            </button>
          </div>
          {savedScripts.length === 0 ? (
            <p className="field-hint">
              Save the current script with its style and language to load it again later.
            </p>
          ) : (
            <ul className="saved-script-list">
              {savedScripts.map((item) => (
                <li key={item.id} className="saved-script-item">
                  <div className="saved-script-copy">
                    <span className="job-title">{item.title}</span>
                    <span className="note-meta">
                      {item.style} · {item.language} · {formatTime(item.created_at)}
                    </span>
                  </div>
                  <div className="job-actions">
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => loadSavedScript(item)}
                    >
                      Load
                    </button>
                    <button
                      type="button"
                      className="text-button danger-text"
                      onClick={() => void deleteSavedScript(item.id)}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="presenter-queue" aria-label="Recent renders">
          <div className="presenter-queue-head">
            <span className="field-label">Recent renders</span>
            <div className="presenter-queue-actions">
              <button
                type="button"
                className="text-button"
                onClick={() => void exportPack()}
                disabled={
                  exportPackBusy ||
                  !jobs.some((job) => job.status === 'ready' && job.video_url)
                }
                title="Download every ready clip with thumbnails, SRT/VTT subtitles, signed provenance and a manifest as one ZIP"
              >
                {exportPackBusy ? 'Preparing pack…' : 'Export pack (.zip)'}
              </button>
              <button
              type="button"
              className="ghost-button"
              onClick={() => void addToQueue()}
              disabled={queueBusy || !script.trim() || !renderAvailable}
              title={
                renderAvailable
                  ? 'Queue this script for background rendering'
                  : 'Video rendering isn’t set up yet — save the script and render later'
              }
            >
              {queueBusy ? 'Adding…' : '＋ Add to queue'}
              </button>
            </div>
          </div>
          <details className="presenter-batch-help">
            <summary>Batch tips</summary>
            <p className="field-hint">
              Clips render one at a time in the background and appear here when ready. Put a line
              containing <code>---</code> between scripts to queue a batch of up to 10.
            </p>
          </details>
          {jobs.length === 0 ? (
            <p className="field-hint">Nothing queued yet.</p>
          ) : (
            <ul className="job-list">
              {jobs.map((job) => (
                <li key={job.id} className="job-item">
                  {job.status === 'ready' && job.thumbnail_url && (
                    <img
                      className="job-thumb"
                      src={job.thumbnail_url}
                      alt={`Thumbnail for ${job.title}`}
                      loading="lazy"
                    />
                  )}
                  <div className="job-copy">
                    <span className="job-title">{job.title}</span>
                    <span className="note-meta">
                      <span className={`job-status job-status-${job.status}`}>{job.status}</span>
                      {job.aspect && job.aspect !== 'original' ? ` · ${job.aspect}` : ''}
                      {job.captions === 'burned' ? ' · CC burned in' : ''}
                    </span>
                    {job.status === 'failed' && (
                      <p className="job-error-card" role="alert">
                        <strong>Render failed:</strong> {job.error || 'The renderer returned an error.'}{' '}
                        <a
                          className="text-button"
                          href="https://github.com/michaelatamuk/avatar#readme"
                          target="_blank"
                          rel="noreferrer"
                        >
                          Setup guide
                        </a>
                      </p>
                    )}
                  </div>
                  <div className="job-actions">
                    {job.status === 'ready' && job.video_url && (
                      <a
                        className="download-link"
                        href={job.video_url}
                        download={`${slug}-${job.id.slice(0, 6)}.mp4`}
                      >
                        Download
                      </a>
                    )}
                    {job.status === 'ready' && job.thumbnail_url && (
                      <a
                        className="text-button"
                        href={job.thumbnail_url}
                        download={`${slug}-${job.id.slice(0, 6)}-thumb.jpg`}
                        title="Download the JPEG thumbnail for this clip"
                      >
                        Thumbnail
                      </a>
                    )}
                    {job.status === 'ready' && (
                      <>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => void downloadJobSubtitles(job.id, 'srt')}
                          disabled={jobSubtitleBusy !== null}
                          title="Download estimated SRT subtitles for this clip"
                        >
                          {jobSubtitleBusy === `${job.id}:srt` ? '…' : 'SRT'}
                        </button>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => void downloadJobSubtitles(job.id, 'vtt')}
                          disabled={jobSubtitleBusy !== null}
                          title="Download estimated WebVTT subtitles for this clip"
                        >
                          {jobSubtitleBusy === `${job.id}:vtt` ? '…' : 'VTT'}
                        </button>
                      </>
                    )}
                    {job.status === 'ready' && (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => void downloadJobManifest(job.id)}
                        title="Download the signed provenance manifest for this clip"
                      >
                        Manifest
                      </button>
                    )}
                    {job.status === 'ready' && (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => setShareJobId(job.id)}
                      >
                        Share
                      </button>
                    )}
                    {job.status === 'failed' && (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => void retryJob(job.id)}
                        disabled={retryingJobId !== null}
                        title="Queue this failed clip again"
                      >
                        {retryingJobId === job.id ? 'Retrying…' : 'Retry'}
                      </button>
                    )}
                    {job.status !== 'rendering' && (
                      <button
                        type="button"
                        className="text-button danger-text"
                        onClick={() => void removeJob(job.id)}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="modal-actions presenter-actions">
          <button
            type="button"
            className="ghost-button"
            onClick={onClose}
            disabled={generating || previewBusy}
          >
            Close
          </button>
          {renderAvailable ? (
            <>
              <button
                type="button"
                className="ghost-button"
                onClick={() => void previewClip()}
                disabled={
                  previewBusy || generating || polishing || !script.trim() || !persona.photo_url
                }
                title="Render only the first few words (~3 seconds) to check framing, voice and captions before a full render"
              >
                {previewBusy ? 'Rendering preview…' : 'Preview 3s'}
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => void generate()}
                disabled={generating || previewBusy || polishing || !script.trim()}
              >
                {generating ? 'Rendering video…' : videoUrl ? 'Regenerate video' : 'Generate video'}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="primary-button"
              onClick={() => void saveScript()}
              disabled={!script.trim() || savingScript}
            >
              {savingScript ? 'Saving…' : 'Save script'}
            </button>
          )}
        </div>
        {shareJobId && (
          <ShareDialog
            resourceType="render"
            resourceId={shareJobId}
            label={persona.name}
            onClose={() => setShareJobId(null)}
          />
        )}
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

export default function App() {
  return (
    <Routes>
      <Route path={ROUTES.verify} element={<VerifyPage />} />
      <Route path="/share/:token" element={<ShareRoute />} />
      <Route path="/embed/:token" element={<EmbedRoute />} />
      <Route
        path={ROUTES.legacyStudio}
        element={<Navigate to={ROUTES.home} replace />}
      />
      <Route path="/settings/models" element={<ModelDestinationPage />} />
      {APP_ROUTE_PATTERNS.filter((pattern) => pattern !== ROUTES.legacyStudio).map((pattern) => (
        <Route key={pattern} path={pattern} element={<Studio />} />
      ))}
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

function Studio() {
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
  const [modalOpen, setModalOpen] = useState(false);
  const [presenterOpen, setPresenterOpen] = useState(false);
  const [presenterSeedOverride, setPresenterSeedOverride] = useState<string | null>(null);
  const [presenterTemplateId, setPresenterTemplateId] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);
  const [channelsOpen, setChannelsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [tasksOpen, setTasksOpen] = useState(false);
  const [mcpOpen, setMcpOpen] = useState(false);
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
  const [editingPersonaId, setEditingPersonaId] = useState<string | null>(null);
  const [editingPersonaFocus, setEditingPersonaFocus] = useState<'knowledge' | null>(null);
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
  const editingPersona = useMemo(
    () => personas.find((persona) => persona.id === editingPersonaId) ?? null,
    [personas, editingPersonaId],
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
  const presenterSeed = useMemo(() => {
    if (presenterSeedOverride !== null) return presenterSeedOverride;
    if (lastAssistant) return lastAssistant.content;
    return `Hello! I'm ${activePersona?.name ?? 'Avatar'}. I'm here to help, listen and bring ideas to life.`;
  }, [lastAssistant, activePersona, presenterSeedOverride]);
  const presenterRenderAvailable = Boolean(
    activePersona && lipsyncReady && voiceReady && activePersona.photo_url,
  );
  const presenterSetupHint = !activePersona
    ? null
    : !activePersona.photo_url
      ? 'Add a photo to this persona to render video. You can still draft, polish and save scripts and download subtitles.'
      : !voiceReady
        ? 'The voice helper is not reachable. You can still draft, polish and save scripts and download subtitles.'
        : !lipsyncReady
          ? 'The video renderer is not connected. You can still draft, polish and save scripts and download subtitles.'
          : null;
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

  function handlePersonaCreated(persona: Persona) {
    stopSpeech();
    clearVideo();
    setPendingAction(null);
    setPersonas((previous) => [...previous, persona]);
    setActivePersonaId(persona.id);
    setActiveConversationId(null);
    setMessages([]);
    setError(null);
    setDraft('');
  }

  function handlePersonaUpdated(persona: Persona) {
    setPersonas((previous) =>
      previous.map((item) => (item.id === persona.id ? persona : item)),
    );
    if (persona.likeness_warning) {
      setLikenessNotice(persona.likeness_warning);
    }
  }

  function handlePersonaDeleted(personaId: string) {
    stopSpeech();
    clearVideo();
    setPendingAction(null);
    setEditingPersonaId(null);
    const remaining = personas.filter((persona) => persona.id !== personaId);
    setPersonas(remaining);
    if (activePersonaId === personaId) {
      const next = remaining[0] ?? null;
      setActivePersonaId(next?.id ?? null);
      const latest = next
        ? conversations
            .filter((conversation) => conversation.persona_id === next.id)
            .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0]
        : undefined;
      setActiveConversationId(latest?.id ?? null);
      setMessages([]);
      if (latest) {
        void api
          .conversation(latest.id)
          .then((detail) => setMessages(detail.messages))
          .catch(() => undefined);
      }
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
      const template = findPresenterTemplate('course-intro');
      setPresenterSeedOverride(template?.starter ?? null);
      setPresenterTemplateId(template?.id ?? null);
      setPresenterOpen(true);
      return;
    }
    if (path === 'ask') {
      const assistant = personas.find((persona) => persona.mode === 'assistant');
      if (assistant) {
        if (assistant.id !== activePersonaId) await selectPersona(assistant.id);
        stopSpeech();
        setEditingPersonaFocus('knowledge');
        setEditingPersonaId(assistant.id);
      }
      return;
    }
    const companion = personas.find((persona) => persona.mode === 'companion');
    if (companion && companion.id !== activePersonaId) await selectPersona(companion.id);
  }

  function openPresenter(templateId: string | null = null, seed: string | null = null) {
    stopSpeech();
    const template = findPresenterTemplate(templateId);
    setPresenterSeedOverride(seed ?? template?.starter ?? null);
    setPresenterTemplateId(template?.id ?? null);
    setPresenterOpen(true);
  }

  function closePresenter() {
    setPresenterOpen(false);
    setPresenterSeedOverride(null);
    setPresenterTemplateId(null);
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
    openPresenter(null, script || null);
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
            setEditingPersonaFocus(null);
            setEditingPersonaId(activePersona.id);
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
          onSelect: () => setModalOpen(true),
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
        setMcpOpen(true);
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
                onClick={() => setImportOpen(true)}
                title="Import an Avatar persona card or a Character Card JSON"
              >
                Import
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => setModalOpen(true)}
                title="Create a new persona"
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
                      {persona.tagline || persona.mode}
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
                aria-label={`Switch persona, current ${activePersona.name}`}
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
                    setEditingPersonaFocus(null);
                    setEditingPersonaId(activePersona.id);
                  }}
                  disabled={busy}
                  title="Edit persona, photo, voice and memory notes"
                >
                  {activePersona.name}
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
                className={`presenter-button ${presenterRenderAvailable ? '' : 'is-draft-only'}`}
                onClick={() => openPresenter()}
                disabled={busy || videoBusy}
                title={
                  presenterRenderAvailable
                    ? 'Turn a script into a lip-synced video'
                    : presenterSetupHint ?? 'Draft, polish and save a script now'
                }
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
            <button type="button" className="text-button" onClick={() => setModalOpen(true)}>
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
                    description={activeMode?.description}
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
                      setEditingPersonaFocus('knowledge');
                      setEditingPersonaId(activePersona.id);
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

      {modalOpen && (
        <CreatePersonaModal
          modes={modes}
          voices={voices}
          defaultVoiceId={defaultVoiceId}
          ttsReady={voiceReady}
          onClose={() => setModalOpen(false)}
          onCreated={handlePersonaCreated}
        />
      )}
      {presenterOpen && activePersona && (
        <PresenterModal
          key={`${activePersona.id}:${presenterTemplateId ?? 'custom'}`}
          persona={activePersona}
          voices={voices}
          initialVoiceId={effectiveVoiceId === 'custom' ? voices[0]?.id ?? 'default' : effectiveVoiceId}
          initialText={presenterSeed}
          renderAvailable={presenterRenderAvailable}
          setupHint={presenterSetupHint}
          initialTemplateId={presenterTemplateId}
          onClose={closePresenter}
        />
      )}
      {editingPersona && (
        <PersonaEditorModal
          key={`${editingPersona.id}:${editingPersonaFocus ?? 'default'}`}
          persona={editingPersona}
          modes={modes}
          voices={voices}
          defaultVoiceId={defaultVoiceId}
          ttsReady={voiceReady}
          autoMemory={meta?.capabilities.auto_memory !== false}
          memoryProposals={meta?.capabilities.memory_proposals !== false}
          focusSection={editingPersonaFocus}
          onClose={() => {
            setEditingPersonaId(null);
            setEditingPersonaFocus(null);
          }}
          onUpdated={handlePersonaUpdated}
          onDeleted={handlePersonaDeleted}
        />
      )}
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
          label={`${activePersona.name} · ${activeConversationId}`}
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
      {importOpen && (
        <ImportPersonaModal
          onClose={() => setImportOpen(false)}
          onImported={handlePersonaCreated}
        />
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
      {mcpOpen && <ConnectorsModal onClose={() => setMcpOpen(false)} />}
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
          setModalOpen(true);
        }}
      />
    </div>
  );
}
