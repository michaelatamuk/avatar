import { afterEach, describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { installFetchMock, type FetchMock } from '../../test/fetchMock';
import {
  makeAuthStatus,
  makeMeta,
  makePersona,
  makeVoiceStatus,
} from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ToastProvider } from '../../ui/Toast';
import { CapabilitiesProvider } from '../../state/CapabilitiesProvider';
import { ConversationsProvider } from '../../state/ConversationsProvider';
import { LiveCallProvider } from '../../state/LiveCallProvider';
import { PersonasProvider } from '../../state/PersonasProvider';
import { VoiceProvider } from '../../state/VoiceProvider';
import { PRESENTER_TEMPLATES } from '../../presenterTemplates';
import { PresentHome } from './PresentHome';

let fetchMock: FetchMock | null = null;
afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <CapabilitiesProvider>
        <PersonasProvider>
          <ConversationsProvider>
            <VoiceProvider>
              <LiveCallProvider>{children}</LiveCallProvider>
            </VoiceProvider>
          </ConversationsProvider>
        </PersonasProvider>
      </CapabilitiesProvider>
    </ToastProvider>
  );
}

describe('PresentHome extras', () => {
  it('every presenter template states frame, captions and duration hints', () => {
    for (const template of PRESENTER_TEMPLATES) {
      expect(template.name.trim().length).toBeGreaterThan(0);
      expect(['original', '16:9', '9:16']).toContain(template.aspect);
      expect(['none', 'burned']).toContain(template.captions);
      expect(template.meta.length).toBeGreaterThan(0);
      if (template.id !== 'custom') {
        expect(template.starter.length).toBeGreaterThan(10);
        expect(template.meta).toMatch(/\d+s/);
      }
    }
  });

  it('rechecks renderer setup and shows local insights from the studio summary', async () => {
    fetchMock = installFetchMock([
      { path: '/api/auth/status', body: makeAuthStatus() },
      { path: '/api/meta', body: makeMeta() },
      { path: '/api/voice/status', body: makeVoiceStatus({ configured: false, available: false }) },
      { path: '/api/voices', body: { voices: [], default_voice: 'default' } },
      { path: '/api/live/transport', body: { mode: 'websocket' } },
      { path: '/api/personas', body: [makePersona({ id: 'persona-lyra', name: 'Lyra', mode: 'presenter' })] },
      { path: '/api/conversations', body: [] },
      { path: '/api/presenter/jobs', body: [] },
      { path: '/api/presenter/scripts', body: [] },
      { path: '/api/analytics/summary', body: {
        enabled: true,
        days: 30,
        total_events: 5,
        share_views: 3,
        embed_opens: 1,
        embed_messages: 1,
        live_calls: 1,
        call_seconds: 60,
        call_minutes: 1,
        top_questions: [{ question: 'What does the course cover?', count: 2 }],
        by_persona: [],
      } },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/present" element={<PresentHome />} />
        </Routes>
      </Providers>,
      { route: '/present' },
    );
    expect(await screen.findByText('Draft-only mode')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Setup guide' })).toHaveAttribute(
      'href',
      '/docs/guides/README.md',
    );
    const metaCallsBefore = fetchMock.calls.filter((call) => call.url === '/api/meta').length;
    await user.click(screen.getByRole('button', { name: 'Check again' }));
    await waitFor(() =>
      expect(fetchMock!.calls.filter((call) => call.url === '/api/meta').length).toBeGreaterThan(
        metaCallsBefore,
      ),
    );
    expect(await screen.findByText('What your studio is paying attention to')).toBeInTheDocument();
    expect(await screen.findByText('3 share views')).toBeInTheDocument();
    expect(screen.getByText('What does the course cover? (2)')).toBeInTheDocument();
  });

  it('shows the off-by-default local insights note and link to Settings', async () => {
    fetchMock = installFetchMock([
      { path: '/api/auth/status', body: makeAuthStatus() },
      { path: '/api/meta', body: makeMeta() },
      { path: '/api/voice/status', body: makeVoiceStatus({ configured: false, available: false }) },
      { path: '/api/voices', body: { voices: [], default_voice: 'default' } },
      { path: '/api/live/transport', body: { mode: 'websocket' } },
      { path: '/api/personas', body: [makePersona({ id: 'persona-lyra', name: 'Lyra', mode: 'presenter' })] },
      { path: '/api/conversations', body: [] },
      { path: '/api/presenter/jobs', body: [] },
      { path: '/api/presenter/scripts', body: [] },
      { path: '/api/analytics/summary', body: {
        enabled: false,
        days: 30,
        total_events: 0,
        share_views: 0,
        embed_opens: 0,
        embed_messages: 0,
        live_calls: 0,
        call_seconds: 0,
        call_minutes: 0,
        top_questions: [],
        by_persona: [],
      } },
    ]);
    renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/present" element={<PresentHome />} />
        </Routes>
      </Providers>,
      { route: '/present' },
    );
    expect(await screen.findByText(/Local insights are off by default/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Turn on local insights' })).toHaveAttribute(
      'href',
      '/settings/local-insights',
    );
  });
});
