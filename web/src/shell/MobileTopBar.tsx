import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ROUTES } from '../routes';
import type { Conversation, Persona } from '../types';
import { Icon } from '../ui/Icon';
import { Avatar } from '../ui/primitives';
import { Sheet } from '../ui/Sheet';
import { personaDisplayName, personaRoleLabel } from './personaRole';

export interface MobileTopBarProps {
  title: string;
  personas: Persona[];
  activePersonaId?: string | null;
  onSelectPersona?: (personaId: string) => void;
  conversations?: Conversation[];
  onOpenConversation?: (id: string) => void;
  onOpenCommandPalette?: () => void;
  contextLabel?: string;
}

export function MobileTopBar({
  title,
  personas,
  activePersonaId,
  onSelectPersona,
  conversations = [],
  onOpenConversation,
  onOpenCommandPalette,
  contextLabel = 'On this device',
}: MobileTopBarProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const activePersona = personas.find((persona) => persona.id === activePersonaId) ?? null;

  return (
    <header className="ui-mobile-topbar">
      <h1 className="ui-mobile-topbar-title">{title}</h1>
      <div className="ui-mobile-topbar-actions">
        <button
          type="button"
          className="ui-icon-button ui-mobile-persona-button"
          aria-label={
            activePersona
              ? `Switch persona and chats, current ${personaDisplayName(activePersona)}`
              : 'Switch persona and chats'
          }
          onClick={() => setSheetOpen(true)}
        >
          {activePersona ? (
            <Avatar name={activePersona.name} src={activePersona.photo_url} size={28} mode={activePersona.mode} />
          ) : (
            <Icon name="more" size={18} />
          )}
        </button>
        <button
          type="button"
          className="ui-icon-button"
          aria-label="Search or run a command"
          onClick={() => onOpenCommandPalette?.()}
        >
          <Icon name="search" size={18} />
        </button>
      </div>

      <Sheet
        open={sheetOpen}
        titleId="mobile-sheet-title"
        onClose={() => setSheetOpen(false)}
      >
        <h2 id="mobile-sheet-title" className="ui-sr-only">
          Personas, chats and settings
        </h2>
        <p className="ui-sidebar-label">Cast</p>
        <ul className="ui-persona-cast">
          {personas.map((persona) => (
            <li key={persona.id}>
              <button
                type="button"
                className={`ui-persona-cast-button ${
                  persona.id === activePersonaId ? 'is-active' : ''
                }`.trim()}
                onClick={() => {
                  onSelectPersona?.(persona.id);
                  setSheetOpen(false);
                }}
                aria-label={personaDisplayName(persona)}
              >
                <Avatar name={persona.name} src={persona.photo_url} size={36} mode={persona.mode} />
                <span className="ui-persona-cast-copy">
                  <span className="ui-persona-cast-name">{persona.name}</span>
                  <span className="ui-persona-cast-role">{personaRoleLabel(persona)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>

        <p className="ui-sidebar-label">Chats</p>
        {conversations.length === 0 ? (
          <p className="ui-field-hint">No conversations yet.</p>
        ) : (
          <ul className="ui-persona-cast">
            {conversations.slice(0, 8).map((conversation) => (
              <li key={conversation.id}>
                <button
                  type="button"
                  className="ui-persona-cast-button"
                  onClick={() => {
                    onOpenConversation?.(conversation.id);
                    setSheetOpen(false);
                  }}
                >
                  <Icon name="folder" size={16} />
                  <span className="ui-persona-cast-copy">
                    <span className="ui-persona-cast-name">{conversation.title}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="ui-sidebar-divider" role="separator" />
        <nav className="ui-sidebar-nav" aria-label="Mobile settings">
          <Link className="ui-sidebar-link" to={ROUTES.settings()} onClick={() => setSheetOpen(false)}>
            <Icon name="settings" size={18} /> Settings
          </Link>
          <Link className="ui-sidebar-link" to={ROUTES.labs} onClick={() => setSheetOpen(false)}>
            <Icon name="labs" size={18} /> Labs &amp; API
          </Link>
        </nav>
        <div className="ui-context-pill">
          <span className="ui-status-dot" aria-hidden="true" />
          {contextLabel}
        </div>
      </Sheet>
    </header>
  );
}
