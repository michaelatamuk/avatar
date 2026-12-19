import { useNavigate, useParams } from 'react-router-dom';
import { Icon, type IconName } from '../../ui/Icon';
import {
  AboutSection,
  AccountSection,
  AnalyticsSection,
  CareSection,
  DataPrivacySection,
  HouseholdSection,
  InstallSection,
  ModelsDeviceSection,
  PublishingSection,
  SecurityAuditSection,
  SharingSection,
} from './SettingsSections';

interface SettingsNavItem {
  id: string;
  label: string;
  icon: IconName;
}

export const SETTINGS_SECTIONS: SettingsNavItem[] = [
  { id: 'care', label: 'Care', icon: 'sparkles' },
  { id: 'household', label: 'Household', icon: 'home' },
  { id: 'models', label: 'Models & device', icon: 'labs' },
  { id: 'data-privacy', label: 'Data & privacy', icon: 'folder' },
  { id: 'publishing', label: 'Publishing & compliance', icon: 'book' },
  { id: 'sharing', label: 'Sharing', icon: 'studios' },
  { id: 'account', label: 'Account', icon: 'settings' },
  { id: 'install', label: 'Install app', icon: 'play' },
  { id: 'security-audit', label: 'Security & audit', icon: 'search' },
  { id: 'local-insights', label: 'Local insights', icon: 'sparkles' },
  { id: 'about', label: 'About', icon: 'masks' },
];

export function normalizeSettingsSection(section: string | undefined): string {
  return SETTINGS_SECTIONS.some((item) => item.id === section) ? (section as string) : 'care';
}

export function SettingsLayout() {
  const { section } = useParams();
  const navigate = useNavigate();
  const activeId = normalizeSettingsSection(section);
  const active = SETTINGS_SECTIONS.find((item) => item.id === activeId) ?? SETTINGS_SECTIONS[0];

  const content: Record<string, React.ReactNode> = {
    care: <CareSection />,
    household: <HouseholdSection />,
    models: <ModelsDeviceSection />,
    'data-privacy': <DataPrivacySection />,
    publishing: <PublishingSection />,
    sharing: <SharingSection />,
    account: <AccountSection />,
    install: <InstallSection />,
    'security-audit': <SecurityAuditSection />,
    'local-insights': <AnalyticsSection />,
    about: <AboutSection />,
  };

  return (
    <div className="settings-view library-stage-view">
      <header className="settings-hero">
        <div>
          <p className="stage-kicker">
            <span className="stage-kicker-dot" aria-hidden="true" />
            Settings
            <span className="stage-kicker-muted">the backstage desk</span>
          </p>
          <h1>
            Your studio, <em>your way.</em>
          </h1>
          <p className="settings-hero-sub">
            Everything that keeps Avatar feeling like yours: how personas sound and behave, models and connections, privacy, sharing and account.
          </p>
        </div>
      </header>

      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {SETTINGS_SECTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`settings-nav-item ${item.id === activeId ? 'is-active' : ''}`.trim()}
              aria-current={item.id === activeId ? 'page' : undefined}
              onClick={() => navigate(item.id === 'care' ? '/settings' : `/settings/${item.id}`)}
            >
              <Icon name={item.icon} size={18} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <section className="settings-panel" key={activeId} aria-label={`${active.label} settings`}>
          {content[activeId]}
        </section>
      </div>
    </div>
  );
}
