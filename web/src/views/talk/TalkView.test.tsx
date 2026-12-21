import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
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
import { TalkView } from './TalkView';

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

const nova = makePersona({
  id: 'persona-nova',
  name: 'Nova',
  mode: 'companion',
  photo_url: '/nova.jpg',
});
const conversation = makeConversation({
  id: 'conv-1',
  persona_id: 'persona-nova',
  mode: 'companion',
  title: 'Story time',
});

const common = [
  { path: '/api/auth/status', body: makeAuthStatus() },
  { path: '/api/meta', body: makeMeta() },
  { path: '/api/personas', body: [nova] },
  {
    path: '/api/voice/status',
    body: makeVoiceStatus({ configured: true, available: true, tts: true, stt: true }),
  },
  { path: '/api/voices', body: { voices: [], default_voice: 'default' } },
  { path: '/api/live/transport', body: { mode: 'websocket' } },
  { path: '/api/conversations', body: [conversation] },
  { path: '/api/conversations/conv-1', body: makeConversationDetail(conversation, []) },
];

describe('TalkView', () => {
  it('shows fun starters and fills the composer from a chip', async () => {
    fetchMock = installFetchMock(common);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/talk" element={<TalkView />} />
        </Routes>
      </Providers>,
      { route: '/talk' },
    );
    expect(await screen.findByRole('heading', { name: 'Chat with Nova' })).toBeInTheDocument();
    expect(screen.getByText('Say hi to Nova.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tell me a story' }));
    expect(screen.getByLabelText('Message Nova')).toHaveValue('Tell me a story');
  });

  it('sends a message and renders a video reply', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:video-reply');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const reply = makeMessage({
      id: 'a1',
      conversation_id: 'conv-1',
      role: 'assistant',
      content: 'Once upon a time, Milo kept the lighthouse lamp polished.',
    });
    let sentBody: unknown = null;
    fetchMock = installFetchMock([
      ...common,
      {
        method: 'POST',
        path: '/api/conversations/conv-1/messages',
        body: (request: RecordedRequest) => {
          sentBody = request.body;
          return {
            conversation,
            user_message: makeMessage({
              id: 'u1',
              conversation_id: 'conv-1',
              role: 'user',
              content: 'Tell me a story',
            }),
            assistant_message: reply,
            pending_action: null,
          };
        },
      },
      {
        method: 'POST',
        path: '/api/conversations/conv-1/messages/a1/remember',
        body: { id: 'mem-1', persona_id: 'persona-nova', content: 'Saved', created_at: '2026-01-15T10:00:00Z' },
      },
      { method: 'POST', path: '/api/personas/persona-nova/video', body: {} },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/talk" element={<TalkView />} />
        </Routes>
      </Providers>,
      { route: '/talk' },
    );
    const composer = await screen.findByLabelText('Message Nova');
    await user.type(composer, 'Tell me a story{Enter}');
    expect(await screen.findByText(/Milo kept the lighthouse lamp polished/)).toBeInTheDocument();
    expect(String(sentBody)).toContain('"content":"Tell me a story"');

    await user.click(screen.getByRole('button', { name: 'Turn into video' }));
    await waitFor(() =>
      expect(
        fetchMock!.calls.some(
          (call) => call.method === 'POST' && call.url === '/api/personas/persona-nova/video',
        ),
      ).toBe(true),
    );
    expect(await screen.findByLabelText('Nova video reply')).toHaveAttribute('src', 'blob:video-reply');
  });

  it('shows the narrated sentence and active word while the reply audio plays', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:voice-reply');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    class FakeAudio {
      static latest: FakeAudio | null = null;
      src: string;
      duration = 4;
      currentTime = 0;
      onloadedmetadata: (() => void) | null = null;
      ontimeupdate: (() => void) | null = null;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      play = vi.fn(async () => {
        this.onloadedmetadata?.();
        this.ontimeupdate?.();
      });
      pause = vi.fn();
      constructor(src: string) {
        this.src = src;
        FakeAudio.latest = this;
      }
    }
    vi.stubGlobal('Audio', FakeAudio);
    const assistant = makeMessage({
      id: 'a-cap',
      conversation_id: 'conv-1',
      role: 'assistant',
      content: 'First sentence here. Second sentence follows!',
    });
    const detail = makeConversationDetail(conversation, [assistant]);
    fetchMock = installFetchMock([
      ...common.map((route) =>
        route.path === '/api/conversations/conv-1' ? { ...route, body: detail } : route,
      ),
      { method: 'POST', path: '/api/tts', text: 'RIFFfake-wav', contentType: 'audio/wav' },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/talk" element={<TalkView />} />
        </Routes>
      </Providers>,
      { route: '/talk' },
    );
    expect(
      await screen.findByText('First sentence here. Second sentence follows!'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Play voice' }));
    const narrated = await screen.findByLabelText('Narrated reply');
    expect(narrated).toHaveTextContent('First sentence here.');
    expect(narrated).toHaveTextContent('Second sentence follows!');
    expect(screen.queryByRole('region', { name: 'Narration captions' })).not.toBeInTheDocument();
    expect(narrated.querySelector('.narration-word.is-current')).toHaveTextContent('First');
    await waitFor(() => expect(FakeAudio.latest).not.toBeNull());
    await act(async () => {
      const audio = FakeAudio.latest!;
      audio.currentTime = 3.8;
      audio.ontimeupdate?.();
    });
    expect(narrated.querySelector('.narration-word.is-current')).toHaveTextContent('follows!');
    expect(narrated.querySelectorAll('.narration-word.is-spoken')).toHaveLength(5);
    await act(async () => {
      const audio = FakeAudio.latest!;
      audio.currentTime = 4;
      audio.onended?.();
    });
    await waitFor(() =>
      expect(screen.queryByLabelText('Narrated reply')).not.toBeInTheDocument(),
    );
    expect(
      screen.getByText('First sentence here. Second sentence follows!'),
    ).toBeInTheDocument();
  });
});
