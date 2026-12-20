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
import { CreatePersonaView, buildPersonaInputFromTemplate } from './CreatePersonaView';
import { PersonaView } from './PersonaView';
import { findPurposeTemplate } from '../../shell/personaTemplates';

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

const commonRoutes = [
  { path: '/api/auth/status', body: makeAuthStatus() },
  { path: '/api/meta', body: makeMeta() },
  { path: '/api/voice/status', body: makeVoiceStatus({ configured: false, available: false }) },
  { path: '/api/voices', body: { voices: [], default_voice: 'default' } },
  { path: '/api/live/transport', body: { mode: 'websocket' } },
  { path: '/api/conversations', body: [] },
];

function personaRoutes(persona = makePersona()) {
  return [
    ...commonRoutes,
    { path: '/api/personas', body: [persona] },
    { path: '/api/coach/sessions', body: [] },
    { path: '/api/presenter/scripts', body: [] },
    { path: '/api/presenter/jobs', body: [] },
    {
      path: '/api/personas/persona-nova/memories',
      body: [
        {
          id: 'mem-1',
          persona_id: 'persona-nova',
          content: 'Prefers concise feedback',
          created_at: '2026-01-15T10:00:00Z',
          source_quote: 'Keep it short',
        },
      ],
    },
    { method: 'DELETE', path: '/api/personas/persona-nova/memories/mem-1', status: 204, body: undefined },
    { path: '/api/personas/persona-nova/memory-candidates', body: [] },
    { path: '/api/personas/persona-nova/knowledge', body: [] },
    { path: '/api/knowledge/status', body: { configured: false, model: '', provider: '' } },
  ];
}

describe('PersonaView workspace', () => {
  it('shows the header, tabs and overview for a persona', async () => {
    fetchMock = installFetchMock(personaRoutes());
    renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/personas/:id/:tab?" element={<PersonaView />} />
        </Routes>
      </Providers>,
      { route: '/personas/persona-nova' },
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Nova · Companion' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Look & voice' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Memory' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Knowledge' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Settings' })).toBeInTheDocument();
    expect(await screen.findByText('No practice sessions yet.')).toBeInTheDocument();
  });

  it('lets the user edit and forget a memory in the Memory tab', async () => {
    fetchMock = installFetchMock(personaRoutes());
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/personas/:id/:tab?" element={<PersonaView />} />
        </Routes>
      </Providers>,
      { route: '/personas/persona-nova/memory' },
    );
    expect(await screen.findByText('Prefers concise feedback')).toBeInTheDocument();
    expect(screen.getByText(/Keep it short/)).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Forget' })[0]);
    await waitFor(() => expect(screen.queryByText('Prefers concise feedback')).not.toBeInTheDocument());
    expect(fetchMock.calls.some((call) => call.method === 'DELETE')).toBe(true);
  });

  it('blocks custom voice upload until consent is given', async () => {
    fetchMock = installFetchMock(personaRoutes());
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/personas/:id/:tab?" element={<PersonaView />} />
        </Routes>
      </Providers>,
      { route: '/personas/persona-nova/look' },
    );
    await user.click(await screen.findByRole('tab', { name: 'Look & voice' }));
    const saveVoice = await screen.findByRole('button', { name: 'Use this voice' });
    expect(saveVoice).toBeDisabled();
    const consent = screen.getByRole('checkbox', {
      name: /I confirm this is my own voice/,
    });
    expect(consent).not.toBeChecked();
    expect(screen.getByText(/stays in your studio, is never used to train models/)).toBeInTheDocument();
  });

  it('makes a persona figurine preview in the Look & voice tab', async () => {
    const persona = makePersona({ id: 'persona-nova', photo_url: '/api/personas/persona-nova/photo' });
    const figurine = {
      id: 'sculpt-1',
      mode: 'turntable',
      mode_title: 'Turntable preview',
      format: 'gif',
      media_type: 'image/gif',
      filename: 'persona-figurine.gif',
      bytes: 1024,
      width: 256,
      height: 256,
      frames: 12,
      generator: 'local-demo',
      model: 'local-demo',
      label: 'Local preview',
      note: 'Turntable preview rendered locally from the portrait.',
      created_at: '2026-01-15T10:00:00Z',
      download_url: '/api/sculpt/models/sculpt-1/file',
      original_url: '/api/personas/persona-nova/photo',
      persona_id: 'persona-nova',
      persona_name: 'Nova',
    };
    fetchMock = installFetchMock([
      ...personaRoutes(persona),
      {
        method: 'POST',
        path: /^\/api\/personas\/persona-nova\/figurine$/,
        status: 201,
        body: figurine,
      },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/personas/:id/:tab?" element={<PersonaView />} />
        </Routes>
      </Providers>,
      { route: '/personas/persona-nova/look' },
    );
    expect(
      await screen.findByRole('heading', { name: 'Persona figurine' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Make figurine preview' }));
    expect(await screen.findByRole('img', { name: 'Persona figurine preview' })).toHaveAttribute(
      'src',
      '/api/sculpt/models/sculpt-1/file',
    );
    expect(screen.getByText('Local preview')).toBeInTheDocument();
    expect(
      screen.getByText('Turntable preview rendered locally from the portrait.'),
    ).toBeInTheDocument();
    expect(
      fetchMock.calls.some(
        (call) =>
          call.method === 'POST' &&
          call.url === '/api/personas/persona-nova/figurine?mode=turntable',
      ),
    ).toBe(true);
  });

  it('requires confirmation before deleting a persona', async () => {
    fetchMock = installFetchMock(personaRoutes());
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/personas/:id/:tab?" element={<PersonaView />} />
          <Route path="/" element={<div>Home marker</div>} />
        </Routes>
      </Providers>,
      { route: '/personas/persona-nova/settings' },
    );
    await user.click(await screen.findByRole('button', { name: 'Delete persona' }));
    expect(screen.getByText('Delete Nova and all of its data?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('button', { name: 'Confirm delete persona' })).not.toBeInTheDocument();
  });

  it('creates a persona from a purpose template and routes into its first flow', async () => {
    const created = makePersona({ id: 'persona-new', name: 'Maya', mode: 'coach' });
    fetchMock = installFetchMock([
      ...commonRoutes,
      { path: '/api/personas', body: [] },
      { method: 'POST', path: '/api/personas', body: created },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/personas/new" element={<CreatePersonaView />} />
          <Route path="/practice" element={<div>Practice marker</div>} />
        </Routes>
      </Providers>,
      { route: '/personas/new' },
    );
    expect((await screen.findAllByText('Speaking coach')).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: /Speaking coach/ }));
    await user.type(screen.getByLabelText('Name'), 'Maya');
    await user.click(screen.getByRole('button', { name: 'Create speaking coach' }));
    expect(await screen.findByText('Practice marker')).toBeInTheDocument();
    const post = fetchMock.calls.find((call) => call.method === 'POST' && call.url === '/api/personas');
    expect(post).toBeDefined();
    expect(JSON.parse(String(post!.body))).toMatchObject({
      name: 'Maya',
      mode: 'coach',
      tagline: findPurposeTemplate('speaking-coach')!.purpose,
    });
  });

  it('supports keyboard tab switching and opens the shared memory drawer', async () => {
    fetchMock = installFetchMock(personaRoutes());
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/personas/:id/:tab?" element={<PersonaView />} />
        </Routes>
      </Providers>,
      { route: '/personas/persona-nova' },
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Nova · Companion' }),
    ).toBeInTheDocument();
    const overview = screen.getByRole('tab', { name: 'Overview' });
    overview.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Look & voice' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Nova remembers' }));
    const drawer = await screen.findByRole('dialog', { name: 'Nova remembers' });
    expect(drawer).toBeInTheDocument();
    expect(await screen.findByText('Prefers concise feedback')).toBeInTheDocument();
  });

  it('maps templates to role labels, modes and starter prompts', () => {
    const input = buildPersonaInputFromTemplate(findPurposeTemplate('course-presenter')!, '  Lyra  ', 'en');
    expect(input).toMatchObject({
      name: 'Lyra',
      mode: 'presenter',
      language: 'en',
      role_label: 'Presenter',
      default_jobs: ['present', 'talk'],
    });
    expect(input.system_prompt).toContain('presenter');
  });

  it('lets one persona enable all jobs from Settings and saves capabilities', async () => {
    const persona = makePersona({
      id: 'persona-nova',
      name: 'Nova',
      mode: 'companion',
      enabled_jobs: ['talk'],
      tools_enabled: false,
    });
    fetchMock = installFetchMock([
      ...personaRoutes(persona),
      {
        method: 'PATCH',
        path: '/api/personas/persona-nova',
        body: (request: { body: unknown }) => ({
          ...persona,
          ...(JSON.parse(String(request.body)) as Record<string, unknown>),
        }),
      },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/personas/:id/:tab?" element={<PersonaView />} />
        </Routes>
      </Providers>,
      { route: '/personas/persona-nova/settings' },
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Nova · Companion' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('What can this persona help with?'),
    ).toBeInTheDocument();
    for (const label of ['Practice', 'Present', 'Ask', 'Talk', 'Tools']) {
      const checkbox = screen.getByRole('checkbox', {
        name: new RegExp('^' + label),
      }) as HTMLInputElement;
      if (!checkbox.checked) await user.click(checkbox);
    }
    await user.click(screen.getByRole('button', { name: 'Save persona' }));
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.method === 'PATCH')).toBe(true),
    );
    const patch = fetchMock.calls.find((call) => call.method === 'PATCH')!;
    const body = JSON.parse(String(patch.body)) as {
      enabled_jobs: string[];
      tools_enabled: boolean;
    };
    expect(body.enabled_jobs).toEqual(
      expect.arrayContaining(['practice', 'present', 'ask', 'talk', 'tools']),
    );
    expect(body.tools_enabled).toBe(true);
    const stored = JSON.parse(
      window.localStorage.getItem('avatar.personaJobs.v1') || '{}',
    ) as Record<string, string[]>;
    expect(stored['persona-nova']).toEqual(
      expect.arrayContaining(['practice', 'present', 'ask', 'talk', 'tools']),
    );
  });
});
