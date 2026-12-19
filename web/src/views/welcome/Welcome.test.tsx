import { afterEach, describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import {
  makeAuthStatus,
  makeMeta,
  makePersona,
  makeVoiceStatus,
} from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { CapabilitiesProvider } from '../../state/CapabilitiesProvider';
import { PersonasProvider } from '../../state/PersonasProvider';
import { SetupChecklist } from '../../shell/SetupChecklist';
import { WelcomeView } from './WelcomeView';
import { MemoirWelcome } from './MemoirWelcome';

let fetchMock: FetchMock | null = null;
afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
  window.localStorage.clear();
});

describe('Welcome onboarding', () => {
  it('offers five goal-first choices, remembers the choice and cleans legacy keys', async () => {
    window.localStorage.setItem('avatar.welcome.v1.done', '1');
    const { user } = renderWithProviders(
      <Routes>
        <Route path="/welcome" element={<WelcomeView />} />
        <Route path="/welcome/memoir" element={<MemoirWelcome />} />
        <Route path="/practice" element={<div>Practice marker</div>} />
      </Routes>,
      { route: '/welcome' },
    );
    expect(
      screen.getByRole('heading', { name: 'What do you want to do first?' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/You can try the others anytime/)).toBeInTheDocument();
    for (const label of ['Practice', 'Present', 'Ask', 'Memoir', 'Explore']) {
      expect(screen.getByText(label, { exact: true })).toBeInTheDocument();
    }
    expect(window.localStorage.getItem('avatar.welcome.v1.done')).toBeNull();
    expect(screen.getByText('How your data works')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Data & privacy' })).toHaveAttribute(
      'href',
      '/settings/data-privacy',
    );
    expect(screen.getByRole('link', { name: /Make a talking clip from your photo/ })).toHaveAttribute(
      'href',
      '/present/quick',
    );
    expect(screen.getAllByRole('link').filter((link) => link.classList.contains('welcome-choice-card'))[0]).toHaveAttribute(
      'href',
      '/present/quick',
    );
    expect(screen.getByRole('link', { name: /Start your first memory/ })).toHaveAttribute(
      'href',
      '/welcome/memoir',
    );
    expect(screen.getByRole('link', { name: /Make a talking-head clip/ })).toHaveAttribute(
      'href',
      '/present/new?template=course-intro&onboarding=present',
    );
    expect(screen.getByRole('link', { name: /Ask your own documents/ })).toHaveAttribute(
      'href',
      '/ask?onboarding=ask',
    );
    expect(screen.getByRole('link', { name: /Just talk to your persona/ })).toHaveAttribute(
      'href',
      '/talk?onboarding=explore',
    );
    await user.click(screen.getByRole('link', { name: /Rehearse a conversation/ }));
    expect(await screen.findByText('Practice marker')).toBeInTheDocument();
    expect(window.localStorage.getItem('avatar.onboarding.v1.done')).toBe('1');
  });

  it('starts Memoir with a consent gate and saves the first prompt as a note', async () => {
    let noteBody: unknown = null;
    fetchMock = installFetchMock([
      {
        method: 'POST',
        path: '/api/notes',
        body: (request: RecordedRequest) => {
          noteBody = request.body;
          return { id: 'note-1', content: 'x', created_at: '2026-01-15T10:00:00Z' };
        },
      },
    ]);
    const { user } = renderWithProviders(
      <Routes>
        <Route path="/welcome/memoir" element={<MemoirWelcome />} />
      </Routes>,
      { route: '/welcome/memoir' },
    );
    expect(screen.getByRole('heading', { name: 'Your memories stay yours.' })).toBeInTheDocument();
    const save = screen.getByRole('button', { name: 'Save my first memory' });
    expect(save).toBeDisabled();
    await user.click(
      screen.getByRole('checkbox', { name: /I understand how my memories are stored/ }),
    );
    const field = screen.getByLabelText(/First prompt/);
    expect(field).toBeEnabled();
    await user.type(field, 'Fresh bread from my grandmother kitchen.');
    expect(save).toBeEnabled();
    await user.click(save);
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.method === 'POST' && call.url === '/api/notes')).toBe(true),
    );
    expect(String(noteBody)).toContain('Fresh bread from my grandmother kitchen.');
    expect(String(noteBody)).toContain('What is a smell, sound or place');
    expect(await screen.findByText(/Saved to Library/)).toBeInTheDocument();
  });
});

const persona = makePersona({ id: 'persona-vera', name: 'Vera', mode: 'coach' });

describe('SetupChecklist v2', () => {
  it('refreshes live capability status and links to the setup guide', async () => {
    fetchMock = installFetchMock([
      { path: '/api/auth/status', body: makeAuthStatus() },
      { path: '/api/meta', body: makeMeta() },
      { path: '/api/personas', body: [persona] },
      { path: '/api/voice/status', body: makeVoiceStatus({ configured: false, available: false }) },
      { path: '/api/live/transport', body: { mode: 'websocket' } },
    ]);
    const { user } = renderWithProviders(
      <CapabilitiesProvider>
        <PersonasProvider>
          <SetupChecklist />
        </PersonasProvider>
      </CapabilitiesProvider>,
    );
    expect(await screen.findByText('Connect a real model')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Setup guide' })).toHaveAttribute(
      'href',
      '/docs/guides/README.md',
    );
    const metaCallsBefore = fetchMock.calls.filter((call) => call.url === '/api/meta').length;
    await user.click(screen.getByRole('button', { name: 'Check again' }));
    await waitFor(() =>
      expect(fetchMock!.calls.filter((call) => call.url === '/api/meta').length).toBeGreaterThan(
        metaCallsBefore,
      ),
    );
  });
});
