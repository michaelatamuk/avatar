import type { ReactNode } from 'react';
import { AuthScreen } from '../components/AuthScreen';
import { I18nProvider } from '../i18n';
import { ToastProvider } from '../ui/Toast';
import { CapabilitiesProvider, useCapabilities } from './CapabilitiesProvider';
import { ConversationsProvider } from './ConversationsProvider';
import { LiveCallProvider } from './LiveCallProvider';
import { PersonasProvider } from './PersonasProvider';
import { VoiceProvider } from './VoiceProvider';

function AuthGate({ children }: { children: ReactNode }) {
  const { loading, auth, refresh } = useCapabilities();
  if (loading && !auth) {
    return <div className="route-loading">Opening your studio…</div>;
  }
  if (auth && auth.auth_mode === 'accounts' && !auth.authenticated) {
    return <AuthScreen status={auth} onAuthed={() => void refresh()} />;
  }
  return <>{children}</>;
}

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <I18nProvider>
      <ToastProvider>
        <CapabilitiesProvider>
          <PersonasProvider>
            <ConversationsProvider>
              <VoiceProvider>
                <LiveCallProvider>
                  <AuthGate>{children}</AuthGate>
                </LiveCallProvider>
              </VoiceProvider>
            </ConversationsProvider>
          </PersonasProvider>
        </CapabilitiesProvider>
      </ToastProvider>
    </I18nProvider>
  );
}
