import { useEffect } from 'react';
import { formatTime, initials } from '../format';
import type { Conversation, Persona } from '../types';
import { personaDisplayName, personaRoleLabel } from '../shell/personaRole';
import { Icon } from '../ui/Icon';

function useSheetEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
}

interface RecentsSheetProps {
  open: boolean;
  onClose: () => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  busy: boolean;
  onOpen: (conversation: Conversation) => void;
  onNew: () => void;
  onDelete: (conversation: Conversation) => void;
}

export function RecentsSheet({
  open,
  onClose,
  conversations,
  activeConversationId,
  busy,
  onOpen,
  onNew,
  onDelete,
}: RecentsSheetProps) {
  useSheetEscape(open, onClose);
  if (!open) return null;
  return (
    <div
      className="sheet-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="sheet recents-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="recents-sheet-title"
      >
        <div className="sheet-head">
          <h2 id="recents-sheet-title">Recent conversations</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close recents">
            <Icon name="close" size={18} />
          </button>
        </div>
        <button type="button" className="primary-button sheet-primary" onClick={onNew} disabled={busy}>
          + New conversation
        </button>
        {conversations.length === 0 ? (
          <p className="field-hint">No conversations yet. Start a new one and it will appear here.</p>
        ) : (
          <ul className="sheet-list">
            {conversations.map((conversation) => (
              <li key={conversation.id} className="sheet-row">
                <button
                  type="button"
                  className={`conversation-item sheet-conversation ${
                    conversation.id === activeConversationId ? 'is-active' : ''
                  }`}
                  onClick={() => onOpen(conversation)}
                  disabled={busy}
                >
                  <span className="conversation-title">{conversation.title}</span>
                  <span className="conversation-time">{formatTime(conversation.updated_at)}</span>
                </button>
                <button
                  type="button"
                  className="icon-button sheet-delete"
                  onClick={() => onDelete(conversation)}
                  disabled={busy}
                  aria-label={`Delete conversation: ${conversation.title}`}
                >
                  <Icon name="close" size={18} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

interface CastSheetProps {
  open: boolean;
  onClose: () => void;
  personas: Persona[];
  activePersonaId: string | null;
  busy: boolean;
  onSelect: (personaId: string) => void;
  onNewPersona: () => void;
}

export function CastSheet({
  open,
  onClose,
  personas,
  activePersonaId,
  busy,
  onSelect,
  onNewPersona,
}: CastSheetProps) {
  useSheetEscape(open, onClose);
  if (!open) return null;
  return (
    <div
      className="sheet-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="sheet cast-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cast-sheet-title"
      >
        <div className="sheet-head">
          <h2 id="cast-sheet-title">Who&apos;s helping?</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close personas">
            <Icon name="close" size={18} />
          </button>
        </div>
        <ul className="sheet-list">
          {personas.map((persona) => (
            <li key={persona.id}>
              <button
                type="button"
                className={`sheet-persona ${persona.id === activePersonaId ? 'is-active' : ''}`}
                onClick={() => onSelect(persona.id)}
                aria-current={persona.id === activePersonaId ? 'true' : undefined}
                aria-label={personaDisplayName(persona)}
                disabled={busy && persona.id !== activePersonaId}
              >
                <span className={`persona-thumb mode-${persona.mode}`}>
                  {persona.photo_url ? <img src={persona.photo_url} alt="" /> : initials(persona.name)}
                </span>
                <span className="persona-copy">
                  <span className="persona-name">{persona.name}</span>
                  <span className="persona-tagline">
                    {personaRoleLabel(persona)}
                    {persona.tagline ? ` · ${persona.tagline}` : ''}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="ghost-button sheet-primary" onClick={onNewPersona} disabled={busy}>
          + New persona
        </button>
      </section>
    </div>
  );
}
