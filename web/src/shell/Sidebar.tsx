import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { OverflowMenu, type OverflowMenuGroup } from '../components/OverflowMenu';
import { appIdForPath, findApp, type AppCatalogEntry } from '../apps/catalog';
import { useI18n } from '../i18n';
import type { Locale } from '../i18n/messages';
import { ROUTES } from '../routes';
import type { Persona } from '../types';
import { Icon, type IconName } from '../ui/Icon';
import { Avatar } from '../ui/primitives';
import { usePinnedApps } from '../state/appPrefs';
import { applyStudioTheme, readStudioTheme, writeStudioTheme, type StudioTheme } from '../state/theme';
import { personaDisplayName, personaRoleLabel } from './personaRole';

export type CreateOutcome =
  | 'photo-clip'
  | 'clip'
  | 'imagine'
  | 'animate'
  | 'look'
  | 'sing'
  | 'practice'
  | 'ask'
  | 'persona';

const PRIMARY_NAV: { to: string; key: string; icon: IconName; end?: boolean }[] = [
  { to: ROUTES.home, key: 'nav.home', icon: 'home', end: true },
  { to: ROUTES.apps, key: 'nav.apps', icon: 'apps' },
  { to: ROUTES.studios, key: 'nav.studios', icon: 'studios' },
  { to: '/tools', key: 'nav.otherTools', icon: 'book' },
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
        { id: 'photo-clip', label: 'Photo clip', onSelect: () => onCreate?.('photo-clip') },
        { id: 'clip', label: 'New clip', onSelect: () => onCreate?.('clip') },
        { id: 'imagine', label: 'Imagine a picture', onSelect: () => onCreate?.('imagine') },
        { id: 'animate', label: 'Animate a photo', onSelect: () => onCreate?.('animate') },
        { id: 'look', label: 'Look at a photo', onSelect: () => onCreate?.('look') },
        { id: 'sing', label: 'Sing a song', onSelect: () => onCreate?.('sing') },
        { id: 'practice', label: 'Start a practice', onSelect: () => onCreate?.('practice') },
        { id: 'ask', label: 'Ask a question', onSelect: () => onCreate?.('ask') },
        { id: 'persona', label: 'New persona', onSelect: () => onCreate?.('persona') },
      ],
    },
  ];

  const { locale, setLocale, t, options } = useI18n();
  const location = useLocation();
  const pinnedIds = usePinnedApps();
  const quickApps = pinnedIds
    .map((appId) => findApp(appId))
    .filter((app): app is AppCatalogEntry => Boolean(app));
  const activeAppId = appIdForPath(location.pathname);
  const appsActive =
    location.pathname === ROUTES.apps ||
    (activeAppId !== null && !pinnedIds.includes(activeAppId));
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
    <aside className="ui-sidebar" aria-label={t('nav.studioNav')}>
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

      <nav className="ui-sidebar-nav" aria-label={t('nav.primary')}>
        {PRIMARY_NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => {
              const active = item.to === ROUTES.apps ? isActive || appsActive : isActive;
              return `ui-sidebar-link ${active ? 'is-active' : ''}`.trim();
            }}
          >
            <Icon name={item.icon} size={18} />
            {t(item.key)}
          </NavLink>
        ))}
      </nav>

      {quickApps.length > 0 && (
        <div className="ui-sidebar-quick">
          <p className="ui-sidebar-label">{t('nav.quickApps')}</p>
          <nav className="ui-sidebar-nav" aria-label={t('nav.quickApps')}>
            {quickApps.map((app) => {
              const active = activeAppId === app.id;
              return (
                <Link
                  key={app.id}
                  to={app.to}
                  className={`ui-sidebar-link ${active ? 'is-active' : ''}`.trim()}
                  aria-current={active ? 'page' : undefined}
                >
                  <Icon name={app.icon} size={18} />
                  {app.labelKey ? t(app.labelKey) : app.title}
                </Link>
              );
            })}
          </nav>
        </div>
      )}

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

      <label className="ui-language-select">
        <span className="ui-sidebar-label">{t('nav.language')}</span>
        <select
          aria-label={t('nav.language')}
          value={locale}
          onChange={(event) => setLocale(event.target.value as Locale)}
        >
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <button
        type="button"
        className="ui-theme-toggle"
        aria-pressed={theme === 'daylight'}
        onClick={toggleTheme}
      >
        {theme === 'daylight' ? t('nav.evening') : t('nav.daylight')}
      </button>
      <div className="ui-context-pill">
        <span className="ui-status-dot" aria-hidden="true" />
        {contextLabel}
      </div>
    </aside>
  );
}
