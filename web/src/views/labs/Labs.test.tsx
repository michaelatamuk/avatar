import { afterEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { installFetchMock, type FetchMock, type MockRoute } from '../../test/fetchMock';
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
import { LabsLayout } from './LabsLayout';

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

const baseRoutes: MockRoute[] = [
  { path: '/api/auth/status', body: makeAuthStatus() },
  { path: '/api/meta', body: makeMeta() },
  { path: '/api/personas', body: [makePersona()] },
  { path: '/api/voice/status', body: makeVoiceStatus({ configured: true, available: false, tts: false, stt: false, lipsync: false }) },
  { path: '/api/voices', body: { voices: [], default_voice: 'default' } },
  {
    path: '/api/live/transport',
    body: { mode: 'websocket', sample_rate: 16000, format: 'pcm16', channels: 1, turn_server_configured: false },
  },
  { path: '/api/conversations', body: [] },
  { path: '/api/mcp/connectors', body: [] },
  { path: '/api/mcp/approvals', body: [] },
  {
    path: '/api/system/availability',
    body: {
      components: [
        { id: 'text_chat', label: 'Text chat', status: 'available', detail: 'Built-in demo model', setup: '/settings/models' },
        { id: 'voice', label: 'Voice worker (STT + TTS)', status: 'needs_setup', detail: 'Add the optional voice worker on port 8793.', setup: '/settings/models' },
      ],
      reasons: { voice: 'Add the optional voice worker.' },
    },
  },
];

function renderLabs(extra: MockRoute[] = []) {
  fetchMock = installFetchMock([...extra, ...baseRoutes]);
  return renderWithProviders(
    <Providers>
      <Routes>
        <Route path="/labs" element={<LabsLayout />} />
      </Routes>
    </Providers>,
    { route: '/labs' },
  );
}

describe('LabsLayout', () => {
  it('shows Labs sections with honest Available / Needs helper / Contract only badges', async () => {
    const { user } = renderLabs();
    expect(await screen.findByRole('heading', { level: 1, name: /Connect what you actually run/ })).toBeInTheDocument();
    for (const label of ['Connectors (MCP)', 'Developer', 'Streaming & devices', 'Play & host', 'Experimental']) {
      expect(screen.getByRole('tab', { name: label })).toBeInTheDocument();
    }
    expect(await screen.findByRole('heading', { name: 'MCP connectors' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Developer' }));
    expect(await screen.findByRole('heading', { name: 'Developer' })).toBeInTheDocument();
    const webhooks = screen.getByRole('heading', { name: 'Webhooks' }).closest('article')!;
    expect(within(webhooks).getByText('Contract only')).toBeInTheDocument();
    const embeds = screen.getByRole('heading', { name: 'Embeds & visitor channels' }).closest('article')!;
    expect(within(embeds).getByText('Available')).toBeInTheDocument();
    expect(within(embeds).getByRole('link', { name: 'Open Channels' })).toHaveAttribute('href', '/settings/sharing');

    await user.click(screen.getByRole('tab', { name: 'Streaming & devices' }));
    const obs = screen.getByRole('heading', { name: 'OBS / WHEP overlay' }).closest('article')!;
    expect(within(obs).getByText('Needs helper')).toBeInTheDocument();
    expect(within(obs).getByText(/Needs the local video renderer/)).toBeInTheDocument();
    expect(within(obs).getByRole('link', { name: 'Open overlay page' })).toHaveAttribute('href', '/overlay');

    await user.click(screen.getByRole('tab', { name: 'Play & host' }));
    const tabletop = screen.getByRole('heading', { name: 'Tabletop' }).closest('article')!;
    expect(within(tabletop).getByText('Contract only')).toBeInTheDocument();
    expect(within(tabletop).getByText(/Not installed in this build/)).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Experimental' }));
    const insights = screen.getByRole('heading', { name: 'Local insights' }).closest('article')!;
    expect(within(insights).getByText('Available')).toBeInTheDocument();
    expect(within(insights).getByText(/events stay local/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Availability manifest' })).toBeInTheDocument();
    expect(screen.getByText('What is ready in this studio')).toBeInTheDocument();
    expect(screen.getAllByText('Needs setup').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Open setup' })[0]).toHaveAttribute('href', '/settings/models');
  });

  it('manages MCP connectors full-page: create, check health and approve tools', async () => {
    const existing = {
      id: 'conn-1',
      name: 'Notes server',
      url: 'http://127.0.0.1:8765/mcp',
      enabled: false,
      trusted: false,
      allowed_tools: ['search'],
      tool_policies: { search: { scope: 'read', approval_required: true } },
      server_name: 'notes',
      protocol_version: '2025-03-26',
      status: 'unknown',
      last_error: '',
      tools: [
        { name: 'search', description: 'Search notes', allowed: true, approval_required: true, scope: 'read' },
      ],
      created_at: '2026-01-15T10:00:00Z',
      updated_at: '2026-01-15T10:00:00Z',
    };
    const checked = { ...existing, enabled: true, trusted: true, status: 'ok', server_name: 'notes' };
    const created = {
      ...existing,
      id: 'conn-2',
      name: 'Local notes server',
      url: 'http://127.0.0.1:9999/mcp',
      tools: [],
      allowed_tools: [],
    };
    const approval = {
      id: 'appr-1',
      connector_id: 'conn-1',
      connector_name: 'Notes server',
      tool_name: 'search',
      arguments: { q: 'hello' },
      summary: 'Search notes for hello',
      status: 'pending',
      expires_at: '2026-01-15T11:00:00Z',
      created_at: '2026-01-15T10:00:00Z',
    };
    const { user } = renderLabs([
      { path: '/api/mcp/connectors', body: [existing] },
      { path: '/api/mcp/approvals', body: [approval] },
      { method: 'POST', path: '/api/mcp/connectors', body: created },
      { method: 'POST', path: '/api/mcp/connectors/conn-1/check', body: checked },
      {
        method: 'POST',
        path: '/api/mcp/approvals/appr-1/resolve',
        body: { status: 'completed', tool_name: 'search', connector_id: 'conn-1', result: { hits: 1 } },
      },
    ]);
    expect(await screen.findByText('Notes server')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Pending tool approvals')).toBeInTheDocument();
    expect(screen.getByText('Search notes for hello')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Approve once' }));
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.url === '/api/mcp/approvals/appr-1/resolve')).toBe(true),
    );

    const notesCard = screen.getByText('Notes server').closest('li')!;
    await user.click(within(notesCard).getByRole('button', { name: 'Check health & tools' }));
    await waitFor(() => expect(within(notesCard).getByText('ok')).toBeInTheDocument());
    expect(within(notesCard).getByText(/http:\/\/127\.0\.0\.1:8765\/mcp/)).toBeInTheDocument();
    expect(within(notesCard).getByText(/Search notes/)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Name'), 'Local notes server');
    await user.type(screen.getByLabelText('Server URL'), 'http://127.0.0.1:9999/mcp');
    await user.click(screen.getByRole('button', { name: 'Add connector' }));
    expect(await screen.findByText('Local notes server')).toBeInTheDocument();
    const post = fetchMock!.calls.find((call) => call.method === 'POST' && call.url === '/api/mcp/connectors');
    expect(JSON.parse(String(post!.body))).toMatchObject({
      name: 'Local notes server',
      url: 'http://127.0.0.1:9999/mcp',
      enabled: false,
      trusted: false,
    });
  });
});
