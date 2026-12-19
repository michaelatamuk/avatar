import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { OverflowMenu, type OverflowMenuGroup } from '../components/OverflowMenu';
import { ROUTES } from '../routes';
import type { Persona } from '../types';
import { Icon, type IconName } from '../ui/Icon';
import { Avatar } from '../ui/primitives';
import { applyStudioTheme, readStudioTheme, writeStudioTheme, type StudioTheme } from '../state/theme';
import { personaDisplayName, personaRoleLabel } from './personaRole';

export type CreateOutcome = 'clip' | 'practice' | 'ask' | 'persona';

const PRIMARY_NAV: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: ROUTES.home, label: 'Home', icon: 'home', end: true },
  { to: ROUTES.talk, label: 'Talk & Play', icon: 'sparkles' },
  { to: ROUTES.practice, label: 'Practice', icon: 'mic' },
  { to: ROUTES.present, label: 'Present', icon: 'play' },
  { to: ROUTES.ask, label: 'Ask', icon: 'search' },
  { to: ROUTES.studios, label: 'Studios', icon: 'studios' },
  { to: ROUTES.library, label: 'Library', icon: 'folder' },
];

export interface SidebarProps {
  personas: Persona[];
  activePersonaId?: string | null;
  onSelectPersona?: (personaId: string) => void;
  onCreate?: (outcome: CreateOutcome) => void;
  contextLabel?: string;
}

export function Sidebar({
  personas,
  activePersonaId,
  onSelectPersona,
  onCreate,
  contextLabel = 'On this device',
}: SidebarProps) {
  const createGroups: OverflowMenuGroup[] = [
    {
      id: 'create',
      label: 'Create',
      items: [
        { id: 'clip', label: 'New clip', onSelect: () => onCreate?.('clip') },
        { id: 'practice', label: 'Start a practice', onSelect: () => onCreate?.('practice') },
        { id: 'ask', label: 'Ask a question', onSelect: () => onCreate?.('ask') },
        { id: 'persona', label: 'New persona', onSelect: () => onCreate?.('persona') },
      ],
    },
  ];

  const [theme, setTheme] = useState<StudioTheme>(() => readStudioTheme());
  useEffect(() => {
    applyStudioTheme(theme);
  }, [theme]);

  function toggleTheme() {
    const next: StudioTheme = theme === 'daylight' ? 'evening' : 'daylight';
    writeStudioTheme(next);
    setTheme(next);
  }

  return (
    <aside className="ui-sidebar" aria-label="Studio navigation">
      <div className="ui-sidebar-brand">
        <span className="ui-sidebar-mark" aria-hidden="true">
          <span />
        </span>
        <span className="ui-sidebar-brand-copy">
          <span className="ui-sidebar-brand-name">AVATAR</span>
          <span className="ui-sidebar-brand-tag">your AI character studio</span>
        </span>
      </div>
      <div className="ui-sidebar-create">
        <OverflowMenu
          label="Create new"
          groups={createGroups}
          triggerClassName="ui-create-button"
          menuClassName="ui-create-menu"
          triggerContent={
            <>
              <Icon name="plus" size={16} /> Create
            </>
          }
        />
      </div>

      <nav className="ui-sidebar-nav" aria-label="Primary">
        {PRIMARY_NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => `ui-sidebar-link ${isActive ? 'is-active' : ''}`.trim()}
          >
            <Icon name={item.icon} size={18} />
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="ui-sidebar-divider" role="separator" />

      <div>
        <p className="ui-sidebar-label">Your personas</p>
        <ul className="ui-persona-cast">
          {personas.map((persona) => (
            <li key={persona.id}>
              <button
                type="button"
                className={`ui-persona-cast-button ${
                  persona.id === activePersonaId ? 'is-active' : ''
                }`.trim()}
                onClick={() => onSelectPersona?.(persona.id)}
                aria-current={persona.id === activePersonaId ? 'true' : undefined}
                aria-label={personaDisplayName(persona)}
              >
                <Avatar name={persona.name} src={persona.photo_url} size={34} mode={persona.mode} />
                <span className="ui-persona-cast-copy">
                  <span className="ui-persona-cast-name">{persona.name}</span>
                  <span className="ui-persona-cast-role">{personaRoleLabel(persona)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="ui-sidebar-divider" role="separator" />

      <nav className="ui-sidebar-nav" aria-label="Backstage">
        <NavLink
          to={ROUTES.settings()}
          className={({ isActive }) => `ui-sidebar-link ${isActive ? 'is-active' : ''}`.trim()}
        >
          <Icon name="settings" size={18} />
          Settings
        </NavLink>
        <NavLink
          to={ROUTES.labs}
          className={({ isActive }) => `ui-sidebar-link ${isActive ? 'is-active' : ''}`.trim()}
        >
          <Icon name="labs" size={18} />
          Labs &amp; API
        </NavLink>
      </nav>

      <button
        type="button"
        className="ui-theme-toggle"
        aria-pressed={theme === 'daylight'}
        onClick={toggleTheme}
      >
        {theme === 'daylight' ? 'Evening theme' : 'Daylight theme'}
      </button>
      <div className="ui-context-pill">
        <span className="ui-status-dot" aria-hidden="true" />
        {contextLabel}
      </div>
    </aside>
  );
}
