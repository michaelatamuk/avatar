import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { api } from './api';
import { formatTime, initials, speechLanguage, splitSpeech } from './format';
import type {
  Conversation,
  Memory,
  Message,
  Meta,
  ModeName,
  Persona,
  PendingAction,
  PersonaCreateInput,
  SavedNote,
  VoiceOption,
  VoiceStatus,
} from './types';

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
    'Tell me something interesting about yourself.',
    'I want to talk about my day.',
    'Help me think through an idea.',
  ],
  coach: [
    "Let's practise a language together.",
    'Rehearse a job interview with me.',
    'Help me prepare for a hard conversation.',
  ],
  assistant: [
    'What time is it?',
    'Save a note: Buy milk and call mom.',
    'Help me plan my week.',
  ],
  presenter: [
    'Write a short opening speech.',
    'Turn my notes into a talk.',
    'Draft a video script about my product.',
  ],
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

interface CreatePersonaModalProps {
  modes: Meta['modes'];
  voices: VoiceOption[];
  defaultVoiceId: string;
  onClose: () => void;
  onCreated: (persona: Persona) => void;
}

function CreatePersonaModal({
  modes,
  voices,
  defaultVoiceId,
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
  const [photo, setPhoto] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [voiceFile, setVoiceFile] = useState<File | null>(null);
  const [voiceConsent, setVoiceConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const firstFieldRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    firstFieldRef.current?.focus();
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (!photo) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function handlePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setPhoto(file);
  }

  function handleVoiceFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setVoiceFile(file);
    if (!file) setVoiceConsent(false);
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
        created = await api.uploadPersonaPhoto(created.id, photo);
      }
      if (voiceFile) {
        created = await api.uploadPersonaVoice(created.id, voiceFile, voiceConsent);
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
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-persona-title"
        onSubmit={handleSubmit}
      >
        <div className="modal-head">
          <div>
            <p className="eyebrow">Persona studio</p>
            <h2 id="create-persona-title">Create a persona</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="modal-photo-row">
          <div className="photo-preview">
            {previewUrl ? (
              <img src={previewUrl} alt="Selected persona portrait preview" />
            ) : (
              <span>{initials(name)}</span>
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
            <p className="field-hint">
              JPEG, PNG or WebP up to 8 MB. Stored locally on this machine. Add a photo to enable
              lip-synced video replies.
            </p>
          </div>
        </div>

        <div className="modal-voice-row">
          <div className="voice-copy">
            <label className="field-label" htmlFor="persona-voice">
              Voice sample <span className="optional">optional</span>
            </label>
            <input
              id="persona-voice"
              type="file"
              accept="audio/wav,audio/webm,audio/mpeg,audio/ogg,audio/mp4,audio/aac,audio/flac"
              onChange={handleVoiceFile}
            />
            <p className="field-hint">
              10–20 seconds of clear speech. Cloned locally on the GPU worker; the sample and
              consent record stay on this machine.
            </p>
            <label className="consent-label">
              <input
                type="checkbox"
                checked={voiceConsent}
                disabled={!voiceFile}
                onChange={(event) => setVoiceConsent(event.target.checked)}
              />
              <span>I confirm this is my own voice or I have explicit permission to clone it.</span>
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
      </form>
    </div>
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
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal notes-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="notes-modal-title"
      >
        <div className="modal-head">
          <div>
            <p className="eyebrow">Assistant tools</p>
            <h2 id="notes-modal-title">Saved notes</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <p className="field-hint">
          Notes that the assistant saved after you approved the <code>save_note</code> action. They
          live in <code>~/.avatar/notes</code> on your Avatar server.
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
                  ✕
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
      </div>
    </div>
  );
}

interface PersonaEditorModalProps {
  persona: Persona;
  modes: Meta['modes'];
  voices: VoiceOption[];
  defaultVoiceId: string;
  onClose: () => void;
  onUpdated: (persona: Persona) => void;
  onDeleted: (personaId: string) => void;
}

function PersonaEditorModal({
  persona,
  modes,
  voices,
  defaultVoiceId,
  onClose,
  onUpdated,
  onDeleted,
}: PersonaEditorModalProps) {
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
  const [photo, setPhoto] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [voiceFile, setVoiceFile] = useState<File | null>(null);
  const [voiceConsent, setVoiceConsent] = useState(false);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [newMemory, setNewMemory] = useState('');
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [memoryError, setMemoryError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [removingVoice, setRemovingVoice] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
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
    return () => {
      cancelled = true;
    };
  }, [persona.id]);

  useEffect(() => {
    if (!photo) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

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
      });
      if (photo) updated = await api.uploadPersonaPhoto(persona.id, photo);
      if (voiceFile) updated = await api.uploadPersonaVoice(persona.id, voiceFile, voiceConsent);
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
      setVoiceFile(null);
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
    } catch (removeError) {
      setMemoryError(errorMessage(removeError));
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form
        className="modal persona-editor"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-persona-title"
        onSubmit={handleSave}
      >
        <div className="modal-head">
          <div>
            <p className="eyebrow">Persona studio</p>
            <h2 id="edit-persona-title">Edit {persona.name}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="modal-photo-row">
          <div className="photo-preview">
            {previewUrl ? (
              <img src={previewUrl} alt="New persona portrait preview" />
            ) : persona.photo_url ? (
              <img src={persona.photo_url} alt={`${persona.name} portrait`} />
            ) : (
              <span>{initials(name)}</span>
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
              onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
            />
            <p className="field-hint">
              JPEG, PNG or WebP up to 8 MB. A photo enables lip-synced video replies.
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
            <input
              id="edit-persona-voice"
              type="file"
              accept="audio/wav,audio/webm,audio/mpeg,audio/ogg,audio/mp4,audio/aac,audio/flac"
              onChange={(event) => setVoiceFile(event.target.files?.[0] ?? null)}
            />
            <p className="field-hint">
              10–20 seconds of clear speech. Cloned locally on the GPU worker; the sample and
              consent record stay on this machine.
            </p>
            <label className="consent-label">
              <input
                type="checkbox"
                checked={voiceConsent}
                disabled={!voiceFile}
                onChange={(event) => setVoiceConsent(event.target.checked)}
              />
              <span>I confirm this is my own voice or I have explicit permission to clone it.</span>
            </label>
          </div>
        </div>

        <div className="field memory-section">
          <span className="field-label">Memory notes</span>
          <p className="field-hint">
            Notes here are always included when {persona.name} replies. For companions and coaches,
            new facts can also be added automatically from chats — edit or delete them anytime.
          </p>
          {memories.length > 0 ? (
            <ul className="memory-list">
              {memories.map((memory) => (
                <li key={memory.id} className="memory-item">
                  <span>{memory.content}</span>
                  <button
                    type="button"
                    className="icon-button memory-delete"
                    onClick={() => void removeMemory(memory.id)}
                    aria-label={`Delete memory: ${memory.content}`}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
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
          <span className="actions-spacer" />
          <button type="button" className="ghost-button" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="primary-button" disabled={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  );
}

interface PresenterModalProps {
  persona: Persona;
  voices: VoiceOption[];
  initialVoiceId: string;
  initialText: string;
  onClose: () => void;
}

function PresenterModal({
  persona,
  voices,
  initialVoiceId,
  initialText,
  onClose,
}: PresenterModalProps) {
  const [script, setScript] = useState(initialText.slice(0, 2000));
  const [voiceId, setVoiceId] = useState(initialVoiceId);
  const [generating, setGenerating] = useState(false);
  const [polishing, setPolishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const videoUrlRef = useRef<string | null>(null);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (videoUrlRef.current) {
        URL.revokeObjectURL(videoUrlRef.current);
        videoUrlRef.current = null;
      }
    };
  }, [onClose]);

  async function polishScript() {
    const brief = script.trim();
    if (!brief || polishing || generating) return;
    setPolishing(true);
    setError(null);
    try {
      const result = await api.draftPresenter(persona.id, brief);
      setScript(result.script.slice(0, 2000));
    } catch (draftError) {
      setError(errorMessage(draftError));
    } finally {
      setPolishing(false);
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
        speechLanguage(text, persona.language),
        persona.voice_ready ? undefined : voiceId,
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

  const downloadName = `${persona.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'avatar'}-presenter.mp4`;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal presenter-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="presenter-modal-title"
      >
        <div className="modal-head">
          <div>
            <p className="eyebrow">Presenter studio</p>
            <h2 id="presenter-modal-title">Turn a script into a video</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <p className="field-hint">
          {persona.name} appears with your photo and speaks this script with a lip-synced video.
          Rendering runs on the GPU worker and takes about 20–30 seconds.
        </p>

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
          <span className="char-count">{script.length} / 2000</span>
        </div>

        {voices.length > 0 && !persona.voice_ready && (
          <label className="field">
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

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        {videoUrl && (
          <div className="presenter-result">
            <video
              className="presenter-video"
              src={videoUrl}
              controls
              autoPlay
              playsInline
              aria-label={`${persona.name} presenter video`}
            />
            <a className="download-link" href={videoUrl} download={downloadName}>
              Download MP4
            </a>
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={onClose} disabled={generating}>
            Close
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={() => void generate()}
            disabled={generating || polishing || !script.trim()}
          >
            {generating ? 'Rendering video…' : videoUrl ? 'Regenerate video' : 'Generate video'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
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
  const [notesOpen, setNotesOpen] = useState(false);
  const [editingPersonaId, setEditingPersonaId] = useState<string | null>(null);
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
  const providerLabel = meta?.provider.mock ? 'Mock model' : meta?.provider.llm_provider ?? 'Provider';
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
          ? 'Text, spoken replies and lip-sync video replies are live.'
          : 'Text and spoken replies are live. Lip-sync video arrives in the next slice.'
        : voiceStatus?.configured && !voiceStatus.available
          ? 'Voice worker is configured but not reachable yet — text conversation is live.'
          : 'Text conversation is live. Voice, lip-sync and openJiuwen tools arrive in the next milestones.';
  const activeMode = useMemo(
    () => modes.find((item) => item.id === activePersona?.mode),
    [modes, activePersona],
  );
  const presenterSeed = useMemo(() => {
    const lastAssistant = [...messages].reverse().find((message) => message.role === 'assistant');
    if (lastAssistant) return lastAssistant.content;
    return `Hello! I'm ${activePersona?.name ?? 'Avatar'}. I'm here to help, listen and bring ideas to life.`;
  }, [messages, activePersona]);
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
      try {
        const [metaResult, personasResult, conversationsResult, voiceResult, voicesResult] =
          await Promise.all([
            api.meta(),
            api.personas(),
            api.conversations(),
            api.voiceStatus().catch(() => null),
            api.voices().catch(() => null),
          ]);
        if (cancelled) return;
        setMeta(metaResult);
        setPersonas(personasResult);
        setConversations(conversationsResult);
        setVoiceStatus(voiceResult);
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
        if (!cancelled) setError(errorMessage(loadError));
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
  }, []);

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

  async function speak(text: string, persona: Persona) {
    if (!voiceStatus?.available || !voiceStatus.tts || !voiceEnabled) return;
    stopSpeech();
    const run = speechRunRef.current;
    const chunks = splitSpeech(text);
    if (chunks.length === 0) return;
    const language = speechLanguage(text, persona.language);
    const voiceForPersona = persona.voice_ready
      ? undefined
      : persona.voice_id || defaultVoiceId || undefined;
    setSynthesizing(true);
    let pendingBlob: Promise<Blob> | null = null;
    try {
      for (let index = 0; index < chunks.length; index += 1) {
        const blob = await (pendingBlob ??
          api.synthesize(chunks[index], language, persona.id, voiceForPersona));
        pendingBlob = null;
        if (speechRunRef.current !== run) return;
        setSynthesizing(false);
        if (index + 1 < chunks.length) {
          const prefetch = api.synthesize(chunks[index + 1], language, persona.id, voiceForPersona);
          prefetch.catch(() => undefined);
          pendingBlob = prefetch;
        }
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        const audio = new Audio(url);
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
      if (speechRunRef.current === run) setError(errorMessage(speechError));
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

  async function resolveApproval(approved: boolean) {
    if (!activeConversationId || !pendingAction || !activePersona || approving) return;
    stopSpeech();
    setApproving(true);
    setError(null);
    try {
      const result = await api.approveAction(activeConversationId, approved);
      setMessages((previous) => [...previous, result.assistant_message]);
      setConversations((previous) => [
        result.conversation,
        ...previous.filter((item) => item.id !== result.conversation.id),
      ]);
      setPendingAction(result.pending_action ?? null);
      setApproving(false);
      if (result.assistant_message.content) {
        void speak(result.assistant_message.content, activePersona);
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

  async function sendMessage() {
    const text = draft.trim();
    if (!text || busy || !activePersona) return;
    stopSpeech();
    clearVideo();
    setBusy(true);
    setThinking(true);
    setError(null);
    setDraft('');

    try {
      let conversationId = activeConversationId;
      if (!conversationId) {
        const created = await api.createConversation(activePersona.id);
        conversationId = created.id;
        setActiveConversationId(created.id);
        setConversations((previous) => [created, ...previous]);
      }
      const response = await api.sendMessage(conversationId, text);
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
      setThinking(false);
      if (!response.pending_action) {
        void speak(response.assistant_message.content, activePersona);
      }
    } catch (sendError) {
      setError(errorMessage(sendError));
      setDraft(text);
      setThinking(false);
    } finally {
      setBusy(false);
    }
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  }

  return (
    <div className="app-shell">
      <aside className="rail" aria-label="Studio navigation">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <span />
          </div>
          <div>
            <div className="brand-name">AVATAR</div>
            <div className="brand-tag">private embodied agents</div>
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

        <section className="rail-section">
          <div className="rail-heading">
            <span>Personas</span>
            <button
              type="button"
              className="text-button"
              onClick={() => setModalOpen(true)}
              title="Create a new persona"
            >
              + New persona
            </button>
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
          <span className="provider-pill">
            <span className={`status-dot ${meta?.provider.mock ? 'is-mock' : 'is-live'}`} />
            {providerLabel}
          </span>
          <span className="version">v{meta?.version ?? '0.1.0'}</span>
        </footer>
      </aside>

      <main className="stage">
        <header className="stage-header">
          <div className="stage-title">
            <p className="eyebrow">{activeMode?.label ?? 'Just talk'}</p>
            <h1>{activePersona?.name ?? 'Avatar'}</h1>
            <p className="stage-subtitle">
              {activePersona?.tagline || activeMode?.description || 'A private embodied agent.'}
            </p>
          </div>
          <div className="stage-status">
            {activePersona && (
              <button
                type="button"
                className="edit-persona-button"
                onClick={() => {
                  stopSpeech();
                  setEditingPersonaId(activePersona.id);
                }}
                disabled={busy}
                title="Edit persona, photo, voice and memory notes"
              >
                Edit persona
              </button>
            )}
            {voices.length > 0 && activePersona && !activePersona.voice_ready && (
              <label className="voice-select-wrap">
                <span className="sr-only">Voice</span>
                <select
                  className="voice-select"
                  value={effectiveVoiceId}
                  onChange={(event) => void changeVoice(event.target.value)}
                  disabled={busy || videoBusy}
                  title="Voice used for spoken and video replies"
                >
                  {voices.map((voice) => (
                    <option key={voice.id} value={voice.id}>
                      {voice.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {meta?.capabilities.tools && (
              <button
                type="button"
                className="edit-persona-button"
                onClick={() => {
                  stopSpeech();
                  setNotesOpen(true);
                }}
                title="Notes saved by the assistant after your approval"
              >
                Notes
              </button>
            )}
            {lipsyncReady && activePersona && (
              <button
                type="button"
                className="presenter-button"
                onClick={() => {
                  stopSpeech();
                  setPresenterOpen(true);
                }}
                disabled={!activePersona.photo_url || busy || videoBusy}
                title={
                  activePersona.photo_url
                    ? 'Turn a script into a lip-synced video'
                    : 'Add a photo to this persona to use Presenter studio'
                }
              >
                <span aria-hidden="true">▶</span> Presenter studio
              </button>
            )}
            {voiceReady && (
              <button
                type="button"
                className={`voice-toggle ${voiceEnabled ? 'is-on' : ''}`}
                aria-pressed={voiceEnabled}
                onClick={() => {
                  if (voiceEnabled) stopSpeech();
                  setVoiceEnabled((value) => !value);
                }}
                title="Toggle spoken replies"
              >
                <span aria-hidden="true">{voiceEnabled ? '◉' : '○'}</span>
                Voice {voiceEnabled ? 'on' : 'off'}
              </button>
            )}
            <span
              className={`status-badge ${thinking ? 'is-thinking' : speaking ? 'is-speaking' : ''}`}
            >
              <span className="status-dot" />
              {statusLabel}
            </span>
            <span className="local-badge" title={studioBadgeTitle}>
              {studioBadgeLabel}
            </span>
          </div>
        </header>

        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} aria-label="Dismiss error">
              ✕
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
            <section className="presence" aria-label={`${activePersona.name} presence`}>
              <div
                className={`presence-card ${thinking ? 'is-thinking' : ''} ${
                  speaking ? 'is-speaking' : ''
                }`}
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
                    <div className={`presence-monogram mode-${activePersona.mode}`}>
                      {initials(activePersona.name)}
                    </div>
                  )}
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
                  <span
                    className="presence-mode presence-ai-badge"
                    title="AI-generated presence and replies"
                  >
                    AI
                  </span>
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
              <div className="transcript" ref={transcriptRef} aria-live="polite">
                {messages.length === 0 && !thinking ? (
                  <div className="empty-state">
                    <p className="eyebrow">Start talking</p>
                    <h2>
                      {activeMode?.description ?? 'Say hello to get started.'}
                    </h2>
                    <div className="suggestions">
                      {(SUGGESTIONS_BY_MODE[activePersona.mode] ?? SUGGESTIONS_BY_MODE.companion).map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          className="suggestion"
                          onClick={() => {
                            setDraft(suggestion);
                            textareaRef.current?.focus();
                          }}
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((message) => (
                    <article key={message.id} className={`message message-${message.role}`}>
                      <div className="message-meta">
                        <span>
                          {message.role === 'assistant' ? activePersona.name : 'You'}
                        </span>
                        <time dateTime={message.created_at}>{formatTime(message.created_at)}</time>
                      </div>
                      <p className="message-content">{message.content}</p>
                      {message.role === 'assistant' &&
                        lipsyncReady &&
                        activePersona.photo_url && (
                          <div className="message-actions">
                            <button
                              type="button"
                              className="video-button"
                              onClick={() => void makeVideo(message)}
                              disabled={videoBusy || busy}
                            >
                              {videoBusy ? 'Rendering video…' : '▶ Video reply'}
                            </button>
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
                {pendingAction && (
                  <div className="approval-card" role="group" aria-label="Approval required">
                    <p className="approval-title">
                      Approval required · {pendingAction.tool_name}
                    </p>
                    <p className="approval-summary">{pendingAction.summary}</p>
                    {pendingAction.expires_at && (
                      <p className="approval-expiry">
                        Ask again if not decided by {formatTime(pendingAction.expires_at)}
                      </p>
                    )}
                    <div className="approval-actions">
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => void resolveApproval(true)}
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
                  </div>
                )}
              </div>

              <form
                className="composer"
                onSubmit={(event) => {
                  event.preventDefault();
                  void sendMessage();
                }}
              >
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
                      <span className="stop-square" aria-hidden="true" />
                    ) : (
                      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                        <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
                        <path
                          d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                      </svg>
                    )}
                  </button>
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
                <button
                  type="submit"
                  className="send-button"
                  disabled={busy || !draft.trim()}
                  aria-label="Send message"
                >
                  <span aria-hidden="true">↑</span>
                </button>
              </form>
              <p className="composer-hint">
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
          onClose={() => setModalOpen(false)}
          onCreated={handlePersonaCreated}
        />
      )}
      {presenterOpen && activePersona && (
        <PresenterModal
          persona={activePersona}
          voices={voices}
          initialVoiceId={effectiveVoiceId === 'custom' ? voices[0]?.id ?? 'default' : effectiveVoiceId}
          initialText={presenterSeed}
          onClose={() => setPresenterOpen(false)}
        />
      )}
      {editingPersona && (
        <PersonaEditorModal
          key={editingPersona.id}
          persona={editingPersona}
          modes={modes}
          voices={voices}
          defaultVoiceId={defaultVoiceId}
          onClose={() => setEditingPersonaId(null)}
          onUpdated={handlePersonaUpdated}
          onDeleted={handlePersonaDeleted}
        />
      )}
      {notesOpen && <NotesModal onClose={() => setNotesOpen(false)} />}
    </div>
  );
}
