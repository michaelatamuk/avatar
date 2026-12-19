import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { installFetchMock, type FetchMock } from '../test/fetchMock';
import {
  makeAuthStatus,
  makeConversation,
  makeConversationDetail,
  makeMessage,
  makeMeta,
  makePersona,
  makeVoiceStatus,
} from '../test/fixtures';
import { renderWithProviders } from '../test/render';
import { AppProviders } from './AppProviders';
import { CapabilitiesProvider, useCapabilities } from './CapabilitiesProvider';
import { ConversationsProvider, useConversations } from './ConversationsProvider';
import { LiveCallProvider, useLiveCall } from './LiveCallProvider';
import { PersonasProvider, usePersonas } from './PersonasProvider';
import { VoiceProvider, useVoice } from './VoiceProvider';

let fetchMock: FetchMock | null = null;
afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

const baseRoutes = [
  { path: '/api/meta', body: makeMeta() },
  { path: '/api/auth/status', body: makeAuthStatus() },
  { path: '/api/voice/status', body: makeVoiceStatus({ configured: true, available: false }) },
  {
    path: '/api/live/transport',
    body: { mode: 'websocket', sample_rate: 16000, format: 'pcm16', channels: 1 },
  },
  { path: '/api/personas', body: [makePersona()] },
  { path: '/api/voices', body: { voices: [], default_voice: 'default' } },
];

function CapProbe() {
  const caps = useCapabilities();
  return (
    <div>
      <span>{caps.loading ? 'loading' : 'ready'}</span>
      <span>{caps.providerLabel}</span>
      <span>{caps.voiceReady ? 'voice-on' : 'voice-off'}</span>
      <span>{caps.whyUnavailable.voice}</span>
      <button type="button" onClick={() => void caps.refresh()}>Refresh caps</button>
    </div>
  );
}

function PersonaProbe() {
  const personas = usePersonas();
  return (
    <div>
      <span>active:{personas.activePersona?.name ?? 'none'}</span>
      <span>count:{personas.personas.length}</span>
      <button type="button" onClick={() => personas.selectPersona('persona-two')}>Select two</button>
      <button
        type="button"
        onClick={() => void personas.createPersona({ name: 'New', tagline: 'Helper', mode: 'companion', language: 'en', system_prompt: '' })}
      >
        Create
      </button>
    </div>
  );
}

function ConversationProbe() {
  const conv = useConversations();
  return (
    <div>
      <span>count:{conv.conversations.length}</span>
      <span>messages:{conv.messages.map((message) => message.content).join('|')}</span>
      <span>{conv.busy ? 'busy' : 'idle'}</span>
      <button type="button" onClick={() => void conv.openConversation('conv-1')}>Open</button>
      <button type="button" onClick={() => void conv.sendMessage('conv-1', 'Hello')}>Send</button>
      <button type="button" onClick={() => void conv.renameConversation('conv-1', 'Renamed')}>Rename</button>
    </div>
  );
}

function VoiceProbe() {
  const voice = useVoice();
  return (
    <div>
      <span>voice:{voice.voiceEnabled ? 'on' : 'off'}</span>
      <span>voices:{voice.voices.length}</span>
      <span>{voice.error}</span>
      <button type="button" onClick={() => voice.toggleVoice()}>Toggle voice</button>
      <button type="button" onClick={() => void voice.transcribe(new Blob(['x']), 'x.webm').catch(() => undefined)}>
        Transcribe
      </button>
    </div>
  );
}

function LiveProbe() {
  const live = useLiveCall();
  return (
    <div>
      <span>call:{live.activeCall?.conversationId ?? 'none'}</span>
      <span>preflight:{live.preflight.status}</span>
      <button type="button" onClick={() => void live.runPreflight()}>Preflight</button>
      <button type="button" onClick={() => live.openCall('conv-1')}>Open call</button>
      <button type="button" onClick={() => live.closeCall()}>Close call</button>
    </div>
  );
}

describe('state providers', () => {
  it('CapabilitiesProvider loads capabilities and exposes whyUnavailable reasons', async () => {
    fetchMock = installFetchMock(baseRoutes);
    const { user } = renderWithProviders(
      <CapabilitiesProvider>
        <CapProbe />
      </CapabilitiesProvider>,
    );
    expect(await screen.findByText('Demo model')).toBeInTheDocument();
    expect(screen.getByText('voice-off')).toBeInTheDocument();
    expect(screen.getByText('The voice helper is configured but not reachable.')).toBeInTheDocument();
    await waitFor(() => expect(fetchMock!.calls.length).toBeGreaterThanOrEqual(4));
    const callsBefore = fetchMock!.calls.length;
    await user.click(screen.getByRole('button', { name: 'Refresh caps' }));
    await waitFor(() => expect(fetchMock!.calls.length).toBeGreaterThan(callsBefore));
  });

  it('PersonasProvider selects, persists and creates personas', async () => {
    const personaTwo = makePersona({ id: 'persona-two', name: 'Vera', mode: 'coach' });
    fetchMock = installFetchMock([
      ...baseRoutes,
      { path: '/api/personas', body: [makePersona()] },
      { method: 'POST', path: '/api/personas', body: makePersona({ id: 'persona-new', name: 'New' }) },
    ]);
    // ensure personas list includes two
    fetchMock.restore();
    fetchMock = installFetchMock([
      ...baseRoutes.filter((route) => route.path !== '/api/personas'),
      { path: '/api/personas', body: [makePersona(), personaTwo] },
      { method: 'POST', path: '/api/personas', body: makePersona({ id: 'persona-new', name: 'New' }) },
    ]);
    const { user } = renderWithProviders(
      <PersonasProvider>
        <PersonaProbe />
      </PersonasProvider>,
    );
    expect(await screen.findByText('active:Nova')).toBeInTheDocument();
    expect(screen.getByText('count:2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Select two' }));
    expect(screen.getByText('active:Vera')).toBeInTheDocument();
    expect(window.localStorage.getItem('avatar.activePersona.v1')).toBe('persona-two');
    await user.click(screen.getByRole('button', { name: 'Create' }));
    expect(await screen.findByText('count:3')).toBeInTheDocument();
  });

  it('ConversationsProvider opens, sends with optimistic replace, renames', async () => {
    const conversation = makeConversation();
    const userMessage = makeMessage({ id: 'u1', role: 'user', content: 'Hello' });
    const assistantMessage = makeMessage({ id: 'a1', content: 'Hi there' });
    fetchMock = installFetchMock([
      { path: '/api/conversations', body: [conversation] },
      { path: '/api/conversations/conv-1', body: makeConversationDetail(conversation, []) },
      {
        method: 'POST',
        path: '/api/conversations/conv-1/messages',
        body: {
          conversation,
          user_message: userMessage,
          assistant_message: assistantMessage,
          pending_action: null,
        },
      },
      {
        method: 'PATCH',
        path: '/api/conversations/conv-1',
        body: { ...conversation, title: 'Renamed' },
      },
    ]);
    const { user } = renderWithProviders(
      <ConversationsProvider>
        <ConversationProbe />
      </ConversationsProvider>,
    );
    expect(await screen.findByText('count:1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('messages:Hello|Hi there')).toBeInTheDocument();
    expect(screen.queryByText(/pending-/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.method === 'PATCH')).toBe(true),
    );
  });

  it('VoiceProvider persists the toggle and surfaces helper errors', async () => {
    fetchMock = installFetchMock([
      ...baseRoutes,
      {
        method: 'POST',
        path: '/api/stt',
        status: 503,
        body: { detail: 'Voice helper offline' },
      },
    ]);
    const { user } = renderWithProviders(
      <VoiceProvider>
        <VoiceProbe />
      </VoiceProvider>,
    );
    expect(screen.getByText('voice:on')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Toggle voice' }));
    expect(screen.getByText('voice:off')).toBeInTheDocument();
    expect(window.localStorage.getItem('avatar.voice.v1')).toBe('0');
    await user.click(screen.getByRole('button', { name: 'Transcribe' }));
    expect(await screen.findByText('Voice helper offline')).toBeInTheDocument();
  });

  it('AppProviders auth gate shows AuthScreen in unauthenticated accounts mode', async () => {
    fetchMock = installFetchMock([
      ...baseRoutes.filter((route) => route.path !== '/api/auth/status'),
      {
        path: '/api/auth/status',
        body: makeAuthStatus({ auth_mode: 'accounts', authenticated: false }),
      },
      { path: '/api/conversations', body: [] },
    ]);
    renderWithProviders(
      <AppProviders>
        <div>Home marker</div>
      </AppProviders>,
    );
    expect(
      await screen.findByRole('heading', { name: 'Sign in to this Avatar studio' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Home marker')).not.toBeInTheDocument();
  });

  it('LiveCallProvider runs preflight, opens and closes a call socket', async () => {
    fetchMock = installFetchMock(baseRoutes);
    const close = vi.fn();
    class FakeSocket {
      readyState = 1;
      close = close;
      constructor(public url: string) {}
    }
    vi.stubGlobal('WebSocket', FakeSocket as unknown as typeof WebSocket);
    const { user, unmount } = renderWithProviders(
      <LiveCallProvider>
        <LiveProbe />
      </LiveCallProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Preflight' }));
    expect(await screen.findByText('preflight:ready')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open call' }));
    expect(screen.getByText('call:conv-1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close call' }));
    expect(screen.getByText('call:none')).toBeInTheDocument();
    expect(close).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Open call' }));
    unmount();
    expect(close).toHaveBeenCalledTimes(2);
  });
});
