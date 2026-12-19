import { afterEach, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { installFetchMock, type FetchMock } from '../test/fetchMock';
import {
  makeAuthStatus,
  makeMeta,
  makeVoiceStatus,
} from '../test/fixtures';
import { renderWithProviders } from '../test/render';
import { ToastProvider } from '../ui/Toast';
import { CapabilitiesProvider } from '../state/CapabilitiesProvider';
import { TruthPill, truthContextLabel } from './TruthPill';

let fetchMock: FetchMock | null = null;
afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

describe('TruthPill', () => {
  it('labels local, cloud and private server contexts in plain words', () => {
    expect(truthContextLabel(true, 'demo', null, 'localhost')).toBe('On this device');
    expect(truthContextLabel(false, 'qwen2.5:7b', '127.0.0.1', 'localhost')).toBe('On this device');
    expect(truthContextLabel(false, 'gpt-4o-mini', 'api.openai.com', 'localhost')).toBe(
      'Local studio · cloud model: gpt-4o-mini',
    );
    expect(truthContextLabel(false, 'gpt-4o-mini', 'api.openai.com', 'demo.example.com')).toBe(
      'Private server',
    );
  });

  it('opens the destinations sheet from the egress summary for a local demo studio', async () => {
    fetchMock = installFetchMock([
      { path: '/api/meta', body: makeMeta() },
      { path: '/api/voice/status', body: makeVoiceStatus({ configured: false, available: false }) },
      { path: '/api/auth/status', body: makeAuthStatus() },
      { path: '/api/live/transport', body: { mode: 'websocket' } },
      {
        path: '/api/egress/summary',
        body: {
          destinations: [
            { component: 'llm', configured: false, host: null, endpoint: null, provider: 'mock' },
          ],
          configured: [],
          allowlist: [],
          enabled: false,
          redact_cloud: false,
          receipts: [],
          local_only: true,
          mock: true,
          provider: 'mock',
        },
      },
    ]);
    const { user } = renderWithProviders(
      <ToastProvider>
        <CapabilitiesProvider>
          <TruthPill />
        </CapabilitiesProvider>
      </ToastProvider>,
    );
    const pill = await screen.findByRole('button', { name: 'On this device' });
    await user.click(pill);
    expect(await screen.findByRole('heading', { name: 'Model & connections' })).toBeInTheDocument();
    expect(await screen.findByText('Everything runs inside your studio right now.')).toBeInTheDocument();
    expect(fetchMock.calls.some((call) => call.url === '/api/egress/summary')).toBe(true);
  });

  it('labels a cloud model and lists configured destinations in the sheet', async () => {
    fetchMock = installFetchMock([
      {
        path: '/api/meta',
        body: makeMeta({
          provider: {
            llm_provider: 'openai',
            llm_model: 'gpt-4o-mini',
            llm_configured: true,
            mock: false,
          },
        }),
      },
      { path: '/api/voice/status', body: makeVoiceStatus({ configured: false, available: false }) },
      { path: '/api/auth/status', body: makeAuthStatus() },
      { path: '/api/live/transport', body: { mode: 'websocket' } },
      {
        path: '/api/egress/summary',
        body: {
          destinations: [
            {
              component: 'llm',
              configured: true,
              host: 'api.openai.com',
              endpoint: 'https://api.openai.com/v1',
              provider: 'openai',
            },
          ],
          configured: [
            {
              component: 'llm',
              configured: true,
              host: 'api.openai.com',
              endpoint: 'https://api.openai.com/v1',
              provider: 'openai',
            },
          ],
          allowlist: [],
          enabled: false,
          redact_cloud: false,
          receipts: [],
          local_only: false,
          mock: false,
          provider: 'openai',
        },
      },
    ]);
    const { user } = renderWithProviders(
      <ToastProvider>
        <CapabilitiesProvider>
          <TruthPill />
        </CapabilitiesProvider>
      </ToastProvider>,
    );
    const pill = await screen.findByRole('button', {
      name: 'Local studio · cloud model: gpt-4o-mini',
    });
    await user.click(pill);
    expect(
      await screen.findByText('Connected destinations: https://api.openai.com/v1.'),
    ).toBeInTheDocument();
  });
});
