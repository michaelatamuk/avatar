import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import App from './App';
import { installFetchMock, type FetchMock } from './test/fetchMock';
import {
  makeAuthStatus,
  makeConversation,
  makeMessage,
  makeMeta,
  makePersona,
  makeVoiceStatus,
  makeWellbeingStatus,
} from './test/fixtures';
import { renderWithProviders } from './test/render';

let fetchMock: FetchMock | null = null;

beforeEach(() => {
  window.localStorage.setItem('avatar.welcome.v1.done', '1');
  fetchMock = installFetchMock([
    { path: '/api/auth/status', body: makeAuthStatus() },
    { path: '/api/meta', body: makeMeta() },
    { path: '/api/personas', body: [makePersona()] },
    { path: '/api/conversations', body: [] },
    {
      path: '/api/voice/status',
      body: makeVoiceStatus({
        configured: true,
        available: true,
        device: 'local',
        stt: true,
        tts: true,
        lipsync: true,
      }),
    },
    { path: '/api/voices', body: { voices: [], default_voice: 'default' } },
    { path: '/api/coach/scenarios', body: [] },
    { path: '/api/coach/sessions', body: [] },
    { path: '/api/tasks/notifications', body: [] },
    { path: '/api/wellbeing', body: makeWellbeingStatus() },
  ]);
});

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
  window.localStorage.clear();
});

describe('Studio shell', () => {
  it('does not request microphone or camera on first load', async () => {
    const getUserMedia = vi.fn();
    Object.defineProperty(window.navigator, 'mediaDevices', {
      value: { getUserMedia },
      configurable: true,
    });
    renderWithProviders(<App />, { route: '/chat' });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Nova · Companion' }),
    ).toBeInTheDocument();
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('shows the goal-first welcome on a fresh install and remembers the skip', async () => {
    window.localStorage.removeItem('avatar.welcome.v1.done');
    const { user } = renderWithProviders(<App />, { route: '/chat' });
    expect(
      await screen.findByRole('heading', {
        name: 'What should your persona help you do first?',
      }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Skip for now' }));
    expect(
      screen.queryByRole('heading', { name: 'What should your persona help you do first?' }),
    ).not.toBeInTheDocument();
    expect(window.localStorage.getItem('avatar.welcome.v1.done')).toBe('1');
  });

  it('sends on Enter and keeps Shift+Enter inside the composer', async () => {
    fetchMock?.restore();
    const conversation = makeConversation({ id: 'conv-new', title: 'Keyboard chat' });
    const base = [
      { path: '/api/auth/status', body: makeAuthStatus() },
      { path: '/api/meta', body: makeMeta() },
      { path: '/api/personas', body: [makePersona()] },
      { path: '/api/conversations', body: [] },
      {
        path: '/api/voice/status',
        body: makeVoiceStatus({
          configured: true,
          available: true,
          device: 'local',
          stt: true,
          tts: true,
          lipsync: true,
        }),
      },
      { path: '/api/voices', body: { voices: [], default_voice: 'default' } },
      { path: '/api/coach/scenarios', body: [] },
      { path: '/api/coach/sessions', body: [] },
      { path: '/api/tasks/notifications', body: [] },
      { path: '/api/wellbeing', body: makeWellbeingStatus() },
    ];
    fetchMock = installFetchMock([
      ...base,
      { method: 'POST', path: '/api/conversations', body: conversation },
      {
        method: 'POST',
        path: '/api/conversations/conv-new/messages',
        body: {
          conversation,
          user_message: makeMessage({
            id: 'm-user',
            conversation_id: 'conv-new',
            role: 'user',
            content: 'Hello from keyboard',
          }),
          assistant_message: makeMessage({
            id: 'm-assistant',
            conversation_id: 'conv-new',
            role: 'assistant',
            content: 'Keyboard reply',
          }),
        },
      },
    ]);
    const { user } = renderWithProviders(<App />, { route: '/chat' });
    const textarea = await screen.findByLabelText('Message Nova');
    await user.click(textarea);
    await user.keyboard('{Shift>}{Enter}{/Shift}');
    expect(fetchMock.calls.some((call) => call.method === 'POST')).toBe(false);

    await user.clear(textarea);
    await user.type(textarea, 'Hello from keyboard');
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(
        fetchMock!.calls.some(
          (call) => call.method === 'POST' && call.url === '/api/conversations/conv-new/messages',
        ),
      ).toBe(true),
    );
    expect(await screen.findByText('Keyboard reply')).toBeInTheDocument();
  });
});
