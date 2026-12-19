import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import App from './App';
import { installFetchMock, type FetchMock } from './test/fetchMock';
import {
  makeAuthStatus,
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
    renderWithProviders(<App />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Nova' }),
    ).toBeInTheDocument();
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('shows the goal-first welcome on a fresh install and remembers the skip', async () => {
    window.localStorage.removeItem('avatar.welcome.v1.done');
    const { user } = renderWithProviders(<App />);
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
});
