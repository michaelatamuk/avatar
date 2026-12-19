import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { appIdForPath } from '../apps/catalog';
import { ROUTES } from '../routes';
import { recordRecentApp } from '../state/appPrefs';
import type { Conversation, Persona } from '../types';
import { Icon, type IconName } from '../ui/Icon';
import { CommandPalette } from './CommandPalette';
import { MobileTopBar } from './MobileTopBar';
import { Sidebar, type CreateOutcome } from './Sidebar';

const MOBILE_NAV: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: ROUTES.home, label: 'Home', icon: 'home', end: true },
  { to: ROUTES.apps, label: 'Apps', icon: 'apps' },
  { to: ROUTES.studios, label: 'Studios', icon: 'studios' },
  { to: '/tools', label: 'Other tools', icon: 'book' },
];

const TITLES: { prefix: string; title: string }[] = [
  { prefix: '/apps', title: 'Apps' },
  { prefix: '/practice', title: 'Practice' },
  { prefix: '/imagine', title: 'Imagine' },
  { prefix: '/animate', title: 'Animate' },
  { prefix: '/look', title: 'Look' },
  { prefix: '/sing', title: 'Sing' },
  { prefix: '/sound', title: 'Sound' },
  { prefix: '/enhance', title: 'Enhance' },
  { prefix: '/cutout', title: 'Cutout' },
  { prefix: '/present', title: 'Present' },
  { prefix: '/ask', title: 'Ask' },
  { prefix: '/talk', title: 'Talk & Play' },
  { prefix: '/studios', title: 'Studios' },
  { prefix: '/tools', title: 'Other tools' },
  { prefix: '/library', title: 'Library' },
  { prefix: '/personas', title: 'Persona' },
  { prefix: '/settings', title: 'Settings' },
  { prefix: '/labs', title: 'Labs & API' },
];

export function titleForPath(pathname: string): string {
  const match = TITLES.find((item) => pathname === item.prefix || pathname.startsWith(`${item.prefix}/`));
  return match?.title ?? 'Home';
}

export interface AppShellProps {
  children?: ReactNode;
  title?: string;
  personas?: Persona[];
  activePersonaId?: string | null;
  onSelectPersona?: (personaId: string) => void;
  conversations?: Conversation[];
  onOpenConversation?: (conversationId: string) => void;
  onCreate?: (outcome: CreateOutcome) => void;
  onToggleCalm?: () => void;
  onOpenPrivacy?: () => void;
  contextLabel?: string;
}

export function AppShell({
  children,
  title,
  personas = [],
  activePersonaId = null,
  onSelectPersona,
  conversations = [],
  onOpenConversation,
  onCreate,
  onToggleCalm,
  onOpenPrivacy,
  contextLabel,
}: AppShellProps) {
  const location = useLocation();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const resolvedTitle = title ?? titleForPath(location.pathname);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const appId = appIdForPath(location.pathname);
    if (appId) recordRecentApp(appId);
  }, [location.pathname]);

  return (
    <div className="app-shell-v2">
      <a className="ui-sr-only" href="#main-content">
        Skip to content
      </a>
      <Sidebar
        personas={personas}
        activePersonaId={activePersonaId}
        onSelectPersona={onSelectPersona}
        onCreate={onCreate}
        contextLabel={contextLabel}
      />
      <div className="app-shell-main">
        <MobileTopBar
          title={resolvedTitle}
          personas={personas}
          activePersonaId={activePersonaId}
          onSelectPersona={onSelectPersona}
          conversations={conversations}
          onOpenConversation={onOpenConversation}
          onOpenCommandPalette={() => setPaletteOpen(true)}
          contextLabel={contextLabel}
        />
        <main id="main-content" className="app-shell-content" tabIndex={-1}>
          {children ?? <Outlet />}
        </main>
      </div>

      <nav className="ui-bottom-nav" aria-label="Primary mobile navigation">
        {MOBILE_NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => `ui-bottom-nav-link ${isActive ? 'is-active' : ''}`.trim()}
          >
            <Icon name={item.icon} size={20} />
            {item.label}
          </NavLink>
        ))}
        <button
          type="button"
          className="ui-bottom-nav-link ui-bottom-nav-button"
          onClick={() => setPaletteOpen(true)}
        >
          <Icon name="search" size={20} />
          Search
        </button>
      </nav>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        personas={personas}
        onSelectPersona={onSelectPersona}
        onToggleCalm={onToggleCalm}
        onOpenPrivacy={onOpenPrivacy}
      />
    </div>
  );
}
