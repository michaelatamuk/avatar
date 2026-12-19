import { afterEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { installFetchMock, type FetchMock, type MockRoute } from '../../test/fetchMock';
import {
  makeAuthStatus,
  makeConversation,
  makeMeta,
  makePersona,
  makeRenderJob,
  makeVoiceStatus,
} from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ToastProvider } from '../../ui/Toast';
import { CapabilitiesProvider } from '../../state/CapabilitiesProvider';
import { ConversationsProvider } from '../../state/ConversationsProvider';
import { LiveCallProvider } from '../../state/LiveCallProvider';
import { PersonasProvider } from '../../state/PersonasProvider';
import { VoiceProvider } from '../../state/VoiceProvider';
import { markGeneralThread } from '../ask/askMarkers';
import { LibraryView } from './LibraryView';
import {
  auditEventLabel,
  auditSummary,
  conversationWorkspace,
  groupConversationsByPersona,
  normalizeLibraryTab,
} from './libraryUtils';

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

const nova = makePersona({ id: 'persona-nova', name: 'Nova', mode: 'companion' });
const vera = makePersona({ id: 'persona-vera', name: 'Vera', mode: 'coach' });
const atlas = makePersona({
  id: 'persona-atlas',
  name: 'Atlas',
  mode: 'assistant',
  knowledge_enabled: true,
});
const lyra = makePersona({ id: 'persona-lyra', name: 'Lyra', mode: 'presenter' });

const baseRoutes = [
  { path: '/api/auth/status', body: makeAuthStatus() },
  { path: '/api/meta', body: makeMeta() },
  { path: '/api/personas', body: [nova, vera, atlas, lyra] },
  {
    path: '/api/voice/status',
    body: makeVoiceStatus({ configured: false, available: false }),
  },
  { path: '/api/voices', body: { voices: [], default_voice: 'default' } },
  { path: '/api/live/transport', body: { mode: 'websocket' } },
];

function renderLibrary(route: string, extra: MockRoute[] = []) {
  fetchMock = installFetchMock([...baseRoutes, ...extra]);
  return renderWithProviders(
    <Providers>
      <Routes>
        <Route path="/library" element={<LibraryView />} />
      </Routes>
    </Providers>,
    { route },
  );
}

describe('library helpers', () => {
  it('normalizes tabs, labels audit events and resolves conversation workspaces', () => {
    expect(normalizeLibraryTab('notes')).toBe('notes');
    expect(normalizeLibraryTab('bogus')).toBe('clips');
    expect(normalizeLibraryTab(null)).toBe('clips');
    expect(auditEventLabel('persona.created')).toBe('Persona created');
    expect(auditEventLabel('custom_event.name')).toBe('Custom event name');
    expect(auditSummary({ event: 'x', ts: 'now', persona: 'Nova', count: 2 })).toContain('persona: Nova');
    expect(conversationWorkspace({ id: 'c1', mode: 'coach' }).to).toBe('/practice/s/c1');
    expect(conversationWorkspace({ id: 'c1', mode: 'assistant' }).to).toBe('/ask/t/c1');
    expect(conversationWorkspace({ id: 'c1', mode: 'companion' }).to).toBe('/chat');
  });

  it('groups conversations by persona with search filtering', () => {
    const conversations = [
      makeConversation({ id: 'c1', persona_id: 'persona-vera', title: 'Interview practice', updated_at: '2026-01-15T10:00:00Z' }),
      makeConversation({ id: 'c2', persona_id: 'persona-vera', title: 'Pitch rehearsal', updated_at: '2026-01-16T10:00:00Z' }),
      makeConversation({ id: 'c3', persona_id: 'persona-nova', title: 'Evening chat', updated_at: '2026-01-14T10:00:00Z' }),
    ];
    const groups = groupConversationsByPersona(conversations, [nova, vera]);
    expect(groups.map((group) => group.personaName)).toEqual(['Nova', 'Vera']);
    expect(groups[1].conversations.map((item) => item.id)).toEqual(['c2', 'c1']);
    const filtered = groupConversationsByPersona(conversations, [nova, vera], 'pitch');
    expect(filtered).toHaveLength(1);
    expect(filtered[0].conversations[0].id).toBe('c2');
  });
});

describe('LibraryView', () => {
  it('syncs tabs from the URL and shows clips aggregated across personas', async () => {
    renderLibrary('/library?tab=clips', [
      { path: '/api/conversations', body: [] },
      {
        path: '/api/presenter/jobs',
        body: [
          makeRenderJob({ id: 'job-1', title: 'Course intro', persona_id: 'persona-lyra' }),
          makeRenderJob({
            id: 'job-2',
            title: 'Weekly update',
            persona_id: 'persona-vera',
            status: 'rendering',
            video_url: null,
          }),
        ],
      },
    ]);
    expect(await screen.findByRole('heading', { level: 1, name: /The archive/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Clips' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tablist', { name: 'Library sections' })).toHaveClass('ui-tabs');
    expect(await screen.findByText('Course intro')).toBeInTheDocument();
    expect(screen.getByText('Weekly update')).toBeInTheDocument();
    expect(screen.getByText(/Lyra · neutral/)).toBeInTheDocument();
    expect(screen.getByText(/Vera · neutral/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open clip Course intro' })).toHaveAttribute(
      'href',
      '/present/job-1',
    );
    expect(screen.getByText('Rendering…')).toBeInTheDocument();
  });

  it('shows empty states for empty library tabs', async () => {
    renderLibrary('/library?tab=clips', [
      { path: '/api/conversations', body: [] },
      { path: '/api/presenter/jobs', body: [] },
    ]);
    expect(await screen.findByText('No clips yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Present' })).toHaveAttribute('href', '/present');
  });

  it('chats tab groups by persona, searches, renames, deletes and opens the right workspace', async () => {
    const coach = makeConversation({ id: 'conv-coach', persona_id: 'persona-vera', title: 'Interview practice', mode: 'coach' });
    const chat = makeConversation({ id: 'conv-chat', persona_id: 'persona-nova', title: 'Evening chat', mode: 'companion' });
    const { user } = renderLibrary('/library?tab=chats', [
      { path: '/api/conversations', body: [coach, chat] },
      {
        method: 'PATCH',
        path: '/api/conversations/conv-coach',
        body: { ...coach, title: 'Renamed practice' },
      },
      { method: 'DELETE', path: '/api/conversations/conv-chat', status: 204, body: undefined },
    ]);
    expect(await screen.findByRole('tab', { name: 'Chats' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('Interview practice')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open in Practice' })).toHaveAttribute('href', '/practice/s/conv-coach');
    expect(screen.getByRole('link', { name: 'Open in Talk' })).toHaveAttribute('href', '/chat');
    expect(screen.getByRole('region', { name: 'Chats with Vera' })).toBeInTheDocument();

    const search = screen.getByLabelText('Search chats');
    await user.clear(search);
    await user.type(search, 'evening');
    expect(screen.getByText('Evening chat')).toBeInTheDocument();
    expect(screen.queryByText('Interview practice')).not.toBeInTheDocument();
    await user.clear(search);

    const veraGroup = screen.getByRole('region', { name: 'Chats with Vera' });
    await user.click(within(veraGroup).getByRole('button', { name: 'Rename' }));
    const input = screen.getByLabelText(/New title for/);
    await user.clear(input);
    await user.type(input, 'Renamed practice');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(within(veraGroup).getByText('Renamed practice')).toBeInTheDocument());

    const eveningGroup = screen.getByRole('region', { name: 'Chats with Nova' });
    await user.click(within(eveningGroup).getByRole('button', { name: 'Delete' }));
    await user.click(within(eveningGroup).getByRole('button', { name: 'Confirm delete' }));
    await waitFor(() => expect(screen.queryByText('Evening chat')).not.toBeInTheDocument());
    expect(fetchMock!.calls.some((call) => call.method === 'PATCH')).toBe(true);
    expect(fetchMock!.calls.some((call) => call.method === 'DELETE')).toBe(true);
  });

  it('answers and notes tabs show grounded badges, general labels and source links', async () => {
    const ask = makeConversation({ id: 'conv-ask', persona_id: 'persona-atlas', title: 'Brand rules', mode: 'assistant' });
    const general = makeConversation({ id: 'conv-general', persona_id: 'persona-atlas', title: 'General question', mode: 'assistant' });
    markGeneralThread('conv-general');
    const shared = [
      { path: '/api/conversations', body: [ask, general] },
      {
        path: '/api/notes',
        body: [
          { id: 'note-1', content: 'Use warm paper backgrounds.', created_at: '2026-01-15T10:00:00Z', conversation_id: 'conv-ask' },
        ],
      },
      { method: 'DELETE', path: '/api/notes/note-1', status: 204, body: undefined },
    ];
    const first = renderLibrary('/library?tab=answers', shared);
    expect(await screen.findByText('Grounded in documents')).toBeInTheDocument();
    expect(screen.getByText('Not from your files')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Open thread' })[0]).toHaveAttribute('href', '/ask/t/conv-ask');
    expect(await screen.findByText('Use warm paper backgrounds.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Source conversation' })).toHaveAttribute('href', '/ask/t/conv-ask');
    first.unmount();
    fetchMock?.restore();
    fetchMock = null;
    window.localStorage.clear();

    const second = renderLibrary('/library?tab=notes', shared);
    expect(await screen.findByRole('tab', { name: 'Notes' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('Use warm paper backgrounds.')).toBeInTheDocument();
    await second.user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByText('Use warm paper backgrounds.')).not.toBeInTheDocument());
  });

  it('shares tab lists links with copy, open and revoke actions', async () => {
    const share = {
      id: 'share-1',
      token: 'tok-1',
      url: '/share/tok-1',
      resource_type: 'conversation' as const,
      resource_id: 'conv-1',
      label: 'Nova · conv-1',
      protected: false,
      expires_at: null,
      max_views: null,
      views: 2,
      revoked: false,
      created_at: '2026-01-15T10:00:00Z',
    };
    const { user } = renderLibrary('/library?tab=shares', [
      { path: '/api/conversations', body: [makeConversation({ id: 'conv-1' })] },
      { path: '/api/presenter/jobs', body: [] },
      { path: '/api/shares', body: [share] },
      { method: 'DELETE', path: '/api/shares/share-1', status: 204, body: undefined },
    ]);
    expect(await screen.findByText('Nova · conv-1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open public page' }).getAttribute('href')).toContain('/share/tok-1');
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Revoke' }));
    await waitFor(() => expect(screen.queryByText('Nova · conv-1')).not.toBeInTheDocument());
    expect(fetchMock!.calls.some((call) => call.method === 'DELETE' && call.url === '/api/shares/share-1')).toBe(true);
  });

  it('reminders tab filters, creates, acknowledges and cancels tasks', async () => {
    const scheduled = {
      id: 'task-1',
      kind: 'reminder',
      title: 'Call the course group',
      status: 'scheduled',
      due_at: '2026-01-20T10:00:00Z',
      acknowledged: false,
      created_at: '2026-01-15T10:00:00Z',
    };
    const second = { ...scheduled, id: 'task-2', title: 'Cancel me' };
    const { user } = renderLibrary('/library?tab=reminders', [
      { path: '/api/conversations', body: [] },
      { path: '/api/tasks', body: [scheduled, second] },
      {
        method: 'POST',
        path: '/api/tasks',
        body: { ...scheduled, id: 'task-new', title: 'Follow up' },
      },
      {
        method: 'POST',
        path: '/api/tasks/task-1/acknowledge',
        body: { ...scheduled, status: 'done', acknowledged: true },
      },
      { method: 'DELETE', path: '/api/tasks/task-2', status: 204, body: undefined },
    ]);
    const scheduledCard = (await screen.findAllByText('Call the course group'))[0].closest('li')!;
    await user.click(within(scheduledCard).getByRole('button', { name: 'Acknowledge' }));
    await waitFor(() => expect(within(scheduledCard).getByText(/acknowledged/)).toBeInTheDocument());
    const cancelMe = (await screen.findAllByText('Cancel me'))[0].closest('li')!;
    await user.click(within(cancelMe).getByRole('button', { name: 'Cancel reminder' }));
    await waitFor(() => expect(within(cancelMe).queryByRole('button', { name: 'Cancel reminder' })).not.toBeInTheDocument());
    await user.type(screen.getAllByLabelText('Reminder title')[0], 'Follow up');
    await user.type(screen.getAllByLabelText('Due')[0], '2026-01-21T10:00');
    await user.click(screen.getByRole('button', { name: 'Create reminder' }));
    expect((await screen.findAllByText('Follow up')).length).toBeGreaterThan(0);
    expect(fetchMock!.calls.some((call) => call.method === 'POST' && call.url === '/api/tasks')).toBe(true);
    expect(screen.getAllByLabelText('Status filter')[0]).toHaveValue('all');
  });

  it('receipts tab shows human audit labels and download actions', async () => {
    const { user } = renderLibrary('/library?tab=receipts', [
      { path: '/api/conversations', body: [] },
      {
        path: '/api/audit',
        body: [
          { ts: '2026-01-15T10:00:00Z', event: 'persona.created', persona: 'Nova' },
          { ts: '2026-01-15T10:01:00Z', event: 'custom_event', detail: 'something' },
        ],
      },
      { path: '/api/data/export', body: { ok: true } },
      { path: '/api/data/deletion-report', body: { ok: true } },
    ]);
    expect(await screen.findByText('Persona created')).toBeInTheDocument();
    expect(screen.getByText('Custom event')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Security & audit/ })).toHaveAttribute(
      'href',
      '/settings/security-audit',
    );
    await user.click(screen.getByRole('button', { name: 'Download data archive' }));
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.url === '/api/data/export')).toBe(true),
    );
    await user.click(screen.getByRole('button', { name: 'Deletion report' }));
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.url === '/api/data/deletion-report')).toBe(true),
    );
  });
});
