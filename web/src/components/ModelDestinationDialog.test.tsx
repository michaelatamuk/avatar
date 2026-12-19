import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { installFetchMock, type FetchMock } from '../test/fetchMock';
import { makeEgressPolicy, makeMeta } from '../test/fixtures';
import { renderWithProviders } from '../test/render';
import { ModelDestinationDialog } from './ModelDestinationDialog';
import { ModelDestinationPage } from './ModelDestinationPage';

const policy = makeEgressPolicy({
  destinations: [
    {
      component: 'llm',
      configured: true,
      host: 'api.deepseek.com',
      endpoint: 'https://api.deepseek.com',
      provider: 'openai',
    },
    { component: 'worker', configured: false, host: null, endpoint: null, provider: 'avatar-worker' },
    { component: 'swarm', configured: false, host: null, endpoint: null, provider: 'jiuwenswarm' },
  ],
  allowlist: ['api.deepseek.com'],
  enabled: true,
  redact_cloud: true,
});

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

describe('Models & device / What leaves this machine?', () => {
  it('shows the exact model and endpoint for a connected model', async () => {
    fetchMock = installFetchMock([{ path: '/api/egress/policy', body: policy }]);
    const meta = makeMeta({
      provider: {
        llm_provider: 'openai-compatible',
        llm_model: 'deepseek-v4-flash',
        llm_configured: true,
        mock: false,
      },
    });
    renderWithProviders(
      <ModelDestinationDialog open onClose={vi.fn()} meta={meta} />,
    );
    const dialog = await screen.findByRole('dialog', { name: 'What leaves this machine?' });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText('deepseek-v4-flash')).toBeInTheDocument();
    expect(screen.getAllByText('https://api.deepseek.com').length).toBeGreaterThan(0);
    expect(screen.getByText('Model connected')).toBeInTheDocument();
    expect(screen.getByText('OpenAI-compatible HTTP API')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Configured')).toBeInTheDocument());
    expect(screen.getByText(/Outbound host allowlist: api\.deepseek\.com/)).toBeInTheDocument();
    expect(screen.getByText(/Obvious secrets are redacted/)).toBeInTheDocument();
  });

  it('explains that demo replies stay on this machine', async () => {
    fetchMock = installFetchMock([
      {
        path: '/api/egress/policy',
        body: makeEgressPolicy({
          destinations: [
            { component: 'llm', configured: false, host: null, endpoint: null, provider: 'mock' },
            { component: 'worker', configured: false, host: null, provider: 'avatar-worker' },
          ],
        }),
      },
    ]);
    renderWithProviders(<ModelDestinationDialog open onClose={vi.fn()} meta={makeMeta()} />);
    expect(
      await screen.findByText(/Demo replies are generated on this machine/),
    ).toBeInTheDocument();
    expect(screen.getByText('Built-in demo model')).toBeInTheDocument();
    expect(screen.getByText('Local simulation')).toBeInTheDocument();
  });

  it('renders as a standalone settings page with a Home link', async () => {
    fetchMock = installFetchMock([
      { path: '/api/meta', body: makeMeta() },
      { path: '/api/egress/policy', body: policy },
      { path: '/api/conversations', body: [] },
    ]);
    renderWithProviders(<ModelDestinationPage />, { route: '/settings/models' });
    expect(
      await screen.findByRole('heading', { name: 'What leaves this machine?' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '← Back to Home' })).toHaveAttribute('href', '/');
  });
});
