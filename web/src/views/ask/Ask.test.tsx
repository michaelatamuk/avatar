import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import {
  makeAuthStatus,
  makeConversation,
  makeConversationDetail,
  makeMessage,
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
import type { KnowledgeDocument } from '../../types';
import { AskView } from './AskView';
import { citationSummary, parseGroundedAnswer } from './citations';
import { isGeneralThread, markGeneralThread, unmarkGeneralThread } from './askMarkers';

let fetchMock: FetchMock | null = null;
afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
  window.localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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

const atlas = makePersona({
  id: 'persona-atlas',
  name: 'Atlas',
  mode: 'assistant',
  tagline: 'Document guide',
  knowledge_enabled: true,
});
const doc: KnowledgeDocument = {
  id: 'doc-1',
  persona_id: 'persona-atlas',
  title: 'Brand guide',
  filename: 'brand-guide.pdf',
  kind: 'pdf',
  sha256: 'abc',
  chars: 1000,
  chunk_count: 4,
  created_at: '2026-01-15T10:00:00Z',
};
const askConversation = makeConversation({
  id: 'conv-ask',
  persona_id: 'persona-atlas',
  title: 'Brand question',
  mode: 'assistant',
});
const baseRoutes = [
  { path: '/api/auth/status', body: makeAuthStatus() },
  { path: '/api/meta', body: makeMeta() },
  { path: '/api/personas', body: [atlas] },
  {
    path: '/api/voice/status',
    body: makeVoiceStatus({ configured: true, available: true, stt: true, tts: true }),
  },
  {
    path: '/api/voices',
    body: { voices: [{ id: 'default', name: 'Studio default', languages: ['en'], clone: false }], default_voice: 'default' },
  },
  { path: '/api/live/transport', body: { mode: 'websocket' } },
  { path: '/api/knowledge/status', body: { configured: false, model: '', provider: '' } },
];

describe('ask citations and general thread markers', () => {
  it('parses citation markers, maps documents by order and keeps missing sources explicit', () => {
    const parsed = parseGroundedAnswer('Use warm paper [1]. Check contrast [2]. Again [1].', [doc]);
    expect(parsed.hasMarkers).toBe(true);
    expect(parsed.provisional).toBe(true);
    expect(parsed.segments.filter((segment) => segment.type === 'cite')).toHaveLength(3);
    expect(parsed.sources).toHaveLength(2);
    expect(parsed.sources[0]).toMatchObject({ index: 1, label: 'Brand guide', missing: false });
    expect(parsed.sources[1]).toMatchObject({ index: 2, label: 'Source [2] not found', missing: true });
    expect(citationSummary('Use warm paper [1].', [doc])).toBe('1 of 1 cited source linked');
  });

  it('does not invent sources when there are no markers', () => {
    const parsed = parseGroundedAnswer('A plain answer with no markers.', [doc]);
    expect(parsed.hasMarkers).toBe(false);
    expect(parsed.provisional).toBe(false);
    expect(parsed.sources).toEqual([]);
    expect(parsed.segments).toEqual([{ type: 'text', text: 'A plain answer with no markers.' }]);
    expect(citationSummary('A plain answer', [doc])).toBe('No citations');
  });

  it('marks and unmarks general-knowledge threads locally', () => {
    expect(isGeneralThread('conv-x')).toBe(false);
    markGeneralThread('conv-x');
    expect(isGeneralThread('conv-x')).toBe(true);
    unmarkGeneralThread('conv-x');
    expect(isGeneralThread('conv-x')).toBe(false);
  });
});

describe('AskView', () => {
  it('lists documents, uploads, toggles knowledge use and deletes a document', async () => {
    let uploaded = false;
    fetchMock = installFetchMock([
      ...baseRoutes.filter((route) => route.path !== '/api/knowledge/status'),
      { path: '/api/conversations', body: [] },
      { path: '/api/knowledge/status', body: { configured: true, model: 'local', provider: 'local' } },
      {
        path: '/api/personas/persona-atlas/knowledge',
        body: () => (uploaded ? [doc] : []),
      },
      {
        method: 'POST',
        path: '/api/personas/persona-atlas/knowledge',
        body: () => {
          uploaded = true;
          return doc;
        },
      },
      {
        method: 'PATCH',
        path: '/api/personas/persona-atlas',
        body: { ...atlas, knowledge_enabled: false },
      },
      {
        method: 'DELETE',
        path: '/api/personas/persona-atlas/knowledge/doc-1',
        status: 204,
        body: undefined,
      },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/ask" element={<AskView />} />
        </Routes>
      </Providers>,
      { route: '/ask' },
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ask your own documents.' }),
    ).toBeInTheDocument();
    expect(await screen.findByText(/No documents yet/)).toBeInTheDocument();
    const file = new File(['hello'], 'brand-guide.pdf', { type: 'application/pdf' });
    await user.upload(screen.getByLabelText('Add documents'), file);
    expect(await screen.findByText('Brand guide')).toBeInTheDocument();
    expect(screen.getByText('Ready · 4 passages')).toBeInTheDocument();
    expect(screen.getByText(/Local semantic search · on/)).toBeInTheDocument();

    const toggle = screen.getByRole('checkbox', { name: /Use these documents when Atlas answers/ });
    expect(toggle).toBeChecked();
    await user.click(toggle);
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.method === 'PATCH' && call.url === '/api/personas/persona-atlas')).toBe(true),
    );

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByText('Brand guide')).not.toBeInTheDocument());
  });

  it('renders grounded citations, sources, missing-source labels and answer actions', async () => {
    const answer = makeMessage({
      id: 'a1',
      role: 'assistant',
      content: 'Use warm paper [1]. Check contrast [2].',
    });
    const userQuestion = makeMessage({ id: 'u1', role: 'user', content: 'What are the rules?' });
    let savedNote: string | null = null;
    fetchMock = installFetchMock([
      ...baseRoutes,
      { path: '/api/conversations', body: [askConversation] },
      {
        path: '/api/conversations/conv-ask',
        body: makeConversationDetail(askConversation, [userQuestion, answer]),
      },
      { path: '/api/personas/persona-atlas/knowledge', body: [doc] },
      { method: 'POST', path: '/api/tts', body: { ok: true } },
      {
        method: 'POST',
        path: '/api/notes',
        body: (request: RecordedRequest) => {
          const body = request.body as unknown;
          savedNote = typeof body === 'string' ? body : String(body);
          return { id: 'note-answer', content: answer.content, created_at: '2026-01-15T10:00:00Z' };
        },
      },
      { path: '/api/shares', body: [] },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/ask/t/:threadId" element={<AskView />} />
          <Route path="/present/new" element={<div>Present marker</div>} />
        </Routes>
      </Providers>,
      { route: '/ask/t/conv-ask' },
    );
    expect(await screen.findByText('Use warm paper')).toBeInTheDocument();
    expect(screen.getByTitle('Brand guide')).toHaveTextContent('[1]');
    expect(screen.getByTitle(/no matching document/)).toHaveTextContent('[2]');
    const sources = screen.getByRole('region', { name: 'Sources (2)' });
    expect(within(sources).getByText('Brand guide')).toBeInTheDocument();
    expect(within(sources).getByText('Source [2] not found')).toBeInTheDocument();
    expect(within(sources).getByText(/provisional/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Read aloud' }));
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.method === 'POST' && call.url === '/api/tts')).toBe(true),
    );

    await user.click(screen.getByRole('button', { name: 'Save as note' }));
    await waitFor(() => expect(savedNote).toContain('Use warm paper'));
    expect(fetchMock!.calls.some((call) => call.method === 'POST' && call.url === '/api/notes')).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Turn into clip script' }));
    expect(await screen.findByText('Present marker')).toBeInTheDocument();
    expect(window.localStorage.getItem('avatar.presentScriptDraft.v1')).toContain('Use warm paper');
  });

  it('shows a no-answer state and general-thread badge', async () => {
    const general = makeConversation({
      id: 'conv-general',
      persona_id: 'persona-atlas',
      title: 'General question',
      mode: 'assistant',
    });
    markGeneralThread('conv-general');
    fetchMock = installFetchMock([
      ...baseRoutes,
      { path: '/api/conversations', body: [general] },
      {
        path: '/api/conversations/conv-general',
        body: makeConversationDetail(general, [makeMessage({ id: 'a-empty', role: 'assistant', content: '' })]),
      },
      { path: '/api/personas/persona-atlas/knowledge', body: [] },
    ]);
    renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/ask/t/:threadId" element={<AskView />} />
        </Routes>
      </Providers>,
      { route: '/ask/t/conv-general' },
    );
    expect(await screen.findByText(/The model did not return an answer/)).toBeInTheDocument();
    expect(screen.getAllByText('Not from your files').length).toBeGreaterThan(0);
  });

  it('starts a clearly labeled general-knowledge thread from Ask without documents', async () => {
    const created = makeConversation({
      id: 'conv-new',
      persona_id: 'persona-atlas',
      title: 'New conversation',
      mode: 'assistant',
    });
    fetchMock = installFetchMock([
      ...baseRoutes,
      {
        method: 'POST',
        path: '/api/conversations',
        body: created,
      },
      {
        path: '/api/conversations/conv-new',
        body: makeConversationDetail(created, []),
      },
      { path: '/api/personas/persona-atlas/knowledge', body: [] },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/ask" element={<AskView />} />
          <Route path="/ask/t/:threadId" element={<AskView />} />
        </Routes>
      </Providers>,
      { route: '/ask' },
    );
    await screen.findByRole('heading', { level: 1, name: 'Ask your own documents.' });
    await user.click(screen.getAllByRole('button', { name: 'Ask without documents' }).at(-1)!);
    expect((await screen.findAllByText('Not from your files')).length).toBeGreaterThan(0);
    expect(isGeneralThread('conv-new')).toBe(true);
  });

  it('opens documents as a sheet on mobile', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) =>
      ({
        matches: query.includes('720px'),
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as MediaQueryList) as typeof window.matchMedia;
    try {
      fetchMock = installFetchMock([
        ...baseRoutes,
        { path: '/api/conversations', body: [] },
        { path: '/api/personas/persona-atlas/knowledge', body: [doc] },
      ]);
      const { user } = renderWithProviders(
        <Providers>
          <Routes>
            <Route path="/ask" element={<AskView />} />
          </Routes>
        </Providers>,
        { route: '/ask' },
      );
      const button = await screen.findByRole('button', { name: 'Documents (1)' });
      expect(screen.queryByRole('complementary', { name: 'Documents' })).not.toBeInTheDocument();
      await user.click(button);
      const dialog = await screen.findByRole('dialog', { name: 'Documents' });
      expect(within(dialog).getByText('Brand guide')).toBeInTheDocument();
      expect(within(dialog).getByLabelText('Add documents')).toBeInTheDocument();
    } finally {
      window.matchMedia = original;
    }
  });

  it('renders structured sources, opens the source panel and saves note provenance', async () => {
    const userQuestion = makeMessage({ id: 'u1', role: 'user', content: 'What is the warranty?' });
    const answer = makeMessage({
      id: 'a1',
      role: 'assistant',
      content: 'The warranty is 25 years [1].',
      grounding: 'documents',
      sources: [
        {
          index: 1,
          document_id: 'doc-1',
          title: 'Warranty guide',
          filename: 'handbook.txt',
          snippet: 'Solar panel warranty is 25 years. Contact support for claims.',
          chunk_index: 0,
          page: 2,
        },
      ],
    });
    let noteBody: unknown = null;
    fetchMock = installFetchMock([
      ...baseRoutes,
      { path: '/api/conversations', body: [askConversation] },
      {
        path: '/api/conversations/conv-ask',
        body: makeConversationDetail(askConversation, [userQuestion, answer]),
      },
      { path: '/api/personas/persona-atlas/knowledge', body: [doc] },
      {
        method: 'POST',
        path: '/api/notes',
        body: (request: RecordedRequest) => {
          noteBody = request.body;
          return {
            id: 'note-1',
            content: 'The warranty is 25 years [1].',
            created_at: '2026-01-15T10:00:00Z',
            conversation_id: 'conv-ask',
            message_id: 'a1',
          };
        },
      },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/ask/t/:threadId" element={<AskView />} />
        </Routes>
      </Providers>,
      { route: '/ask/t/conv-ask' },
    );
    expect(await screen.findByText(/The warranty is 25 years/)).toBeInTheDocument();
    expect(screen.queryByText('Answered from general knowledge')).not.toBeInTheDocument();
    expect(screen.getByText(/Matched passages from your documents/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open source 1: Warranty guide' }));
    const panel = await screen.findByRole('dialog', { name: 'Warranty guide' });
    expect(within(panel).getByText('Passage 1')).toBeInTheDocument();
    expect(within(panel).getByText('handbook.txt')).toBeInTheDocument();
    expect(within(panel).getByText(/Solar panel warranty is 25 years/)).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Close source' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Save as note' }));
    await waitFor(() => expect(String(noteBody)).toContain('"conversation_id":"conv-ask"'));
    expect(String(noteBody)).toContain('"message_id":"a1"');
  });

  it('shows the no-coverage state and can ask the same question in general mode', async () => {
    const userQuestion = makeMessage({
      id: 'u1',
      role: 'user',
      content: 'Tell me about quantum bananas',
    });
    const noCover = makeMessage({
      id: 'a1',
      role: 'assistant',
      content: 'Your documents do not cover that.',
      grounding: 'none',
      sources: [],
    });
    let sentBody: unknown = null;
    fetchMock = installFetchMock([
      ...baseRoutes,
      { path: '/api/conversations', body: [askConversation] },
      {
        path: '/api/conversations/conv-ask',
        body: (request: RecordedRequest) => {
          if (
            request.method === 'GET'
          ) {
            return makeConversationDetail(askConversation, [userQuestion, noCover]);
          }
          return makeConversationDetail(askConversation, [userQuestion, noCover]);
        },
      },
      {
        method: 'POST',
        path: '/api/conversations/conv-ask/messages',
        body: (request: RecordedRequest) => {
          sentBody = request.body;
          return {
            conversation: askConversation,
            user_message: makeMessage({ id: 'u2', role: 'user', content: 'Tell me about quantum bananas' }),
            assistant_message: makeMessage({
              id: 'a2',
              role: 'assistant',
              content: 'Quantum bananas are a playful thought experiment.',
              grounding: 'general',
              sources: [],
            }),
            pending_action: null,
          };
        },
      },
      { path: '/api/personas/persona-atlas/knowledge', body: [doc] },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/ask/t/:threadId" element={<AskView />} />
        </Routes>
      </Providers>,
      { route: '/ask/t/conv-ask' },
    );
    expect(await screen.findByText("Your documents don't cover that.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add a document' })).toBeInTheDocument();
    expect(screen.queryByText('Answered from general knowledge')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ask using general knowledge' }));
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.method === 'POST' && call.url === '/api/conversations/conv-ask/messages')).toBe(true),
    );
    expect(String(sentBody)).toContain('"general_knowledge":true');
    expect(String(sentBody)).toContain('"content":"Tell me about quantum bananas"');
    expect(await screen.findByText('Answered from general knowledge')).toBeInTheDocument();
  });
});
