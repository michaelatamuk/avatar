import { afterEach, describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { installFetchMock, type FetchMock } from '../test/fetchMock';
import {
  makeAuthStatus,
  makeMeta,
  makePersona,
  makeVoiceStatus,
} from '../test/fixtures';
import { renderWithProviders } from '../test/render';
import { ToastProvider } from '../ui/Toast';
import { CapabilitiesProvider } from '../state/CapabilitiesProvider';
import { ConversationsProvider } from '../state/ConversationsProvider';
import { LiveCallProvider } from '../state/LiveCallProvider';
import { PersonasProvider, usePersonas } from '../state/PersonasProvider';
import { VoiceProvider } from '../state/VoiceProvider';
import { JobCapabilityNotice } from './JobCapabilityNotice';
import type { JobId } from './personaRole';

let fetchMock: FetchMock | null = null;
afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
  window.localStorage.clear();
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

function Harness({ job }: { job: JobId }) {
  const { activePersona } = usePersonas();
  return <JobCapabilityNotice persona={activePersona} job={job} />;
}

const nova = makePersona({
  id: 'persona-nova',
  name: 'Nova',
  mode: 'companion',
  role_label: 'Companion',
  enabled_jobs: ['talk'],
  tools_enabled: false,
});

const common = [
  { path: '/api/auth/status', body: makeAuthStatus() },
  { path: '/api/meta', body: makeMeta() },
  { path: '/api/voice/status', body: makeVoiceStatus({ configured: false, available: false }) },
  { path: '/api/voices', body: { voices: [], default_voice: 'default' } },
  { path: '/api/live/transport', body: { mode: 'websocket' } },
  { path: '/api/conversations', body: [] },
  { path: '/api/personas', body: [nova] },
];

describe('JobCapabilityNotice', () => {
  it('stays hidden when the persona already has the job', async () => {
    fetchMock = installFetchMock(common);
    renderWithProviders(
      <Providers>
        <Harness job="talk" />
      </Providers>,
    );
    await waitFor(() => expect(fetchMock!.calls.some((call) => call.url === '/api/personas')).toBe(true));
    expect(screen.queryByRole('button', { name: /Enable Talk/ })).not.toBeInTheDocument();
  });

  it('enables a job for the chosen persona with one click and saves its capabilities', async () => {
    let patchBody: unknown = null;
    fetchMock = installFetchMock([
      ...common,
      {
        method: 'PATCH',
        path: '/api/personas/persona-nova',
        body: (request: { body: unknown }) => {
          patchBody = request.body;
          return { ...nova, ...(JSON.parse(String(request.body)) as Record<string, unknown>) };
        },
      },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Harness job="practice" />
      </Providers>,
    );
    const enable = await screen.findByRole('button', { name: 'Enable Practice for Nova' });
    expect(screen.getByText(/Nova can take on Practice/)).toBeInTheDocument();
    await user.click(enable);
    expect(await screen.findByText('Practice enabled for Nova')).toBeInTheDocument();
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.method === 'PATCH')).toBe(true),
    );
    const body = JSON.parse(String(patchBody)) as {
      enabled_jobs: string[];
      tools_enabled: boolean;
    };
    expect(body.enabled_jobs).toEqual(['talk', 'practice']);
    expect(body.tools_enabled).toBe(false);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Enable Practice for Nova' })).not.toBeInTheDocument(),
    );
    const stored = JSON.parse(window.localStorage.getItem('avatar.personaJobs.v1') || '{}') as Record<
      string,
      string[]
    >;
    expect(stored['persona-nova']).toEqual(['talk', 'practice']);
  });
});
