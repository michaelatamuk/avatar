import { afterEach, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { installFetchMock, type FetchMock } from '../../test/fetchMock';
import {
  makeAuthStatus,
  makeConversation,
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
import { HomeView } from './HomeView';
import { pickResumeItem } from './useResumeItem';

let fetchMock: FetchMock | null = null;
afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

function HomeHarness() {
  return (
    <ToastProvider>
      <CapabilitiesProvider>
        <PersonasProvider>
          <ConversationsProvider>
            <VoiceProvider>
              <LiveCallProvider>
                <HomeView />
              </LiveCallProvider>
            </VoiceProvider>
          </ConversationsProvider>
        </PersonasProvider>
      </CapabilitiesProvider>
    </ToastProvider>
  );
}

describe('HomeView and useResumeItem', () => {
  it('shows the three outcome cards, setup checklist and truth pill on a fresh demo studio', async () => {
    fetchMock = installFetchMock([
      { path: '/api/auth/status', body: makeAuthStatus() },
      { path: '/api/meta', body: makeMeta() },
      { path: '/api/personas', body: [makePersona()] },
      { path: '/api/voice/status', body: makeVoiceStatus({ configured: false, available: false }) },
      { path: '/api/voices', body: { voices: [], default_voice: 'default' } },
      {
        path: '/api/live/transport',
        body: { mode: 'websocket', sample_rate: 16000, format: 'pcm16', channels: 1 },
      },
      { path: '/api/conversations', body: [] },
      { path: '/api/coach/sessions', body: [] },
      { path: '/api/presenter/jobs', body: [] },
      { path: '/api/tasks', body: [] },
      {
        path: '/api/egress/policy',
        body: {
          destinations: [
            { component: 'llm', configured: false, host: null, endpoint: null, provider: 'mock' },
          ],
          allowlist: [],
          enabled: false,
          redact_cloud: false,
          receipts: [],
        },
      },
    ]);
    renderWithProviders(<HomeHarness />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Say hi to your persona.' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start a practice' })).toHaveAttribute('href', '/practice');
    expect(screen.getByRole('link', { name: 'Create a clip' })).toHaveAttribute('href', '/present');
    expect(screen.getByRole('link', { name: 'Ask a question' })).toHaveAttribute('href', '/ask');
    expect((await screen.findAllByRole('link', { name: 'Play with Nova' }))[0]).toHaveAttribute('href', '/talk');
    expect(screen.getByRole('link', { name: 'Cast a new character' })).toHaveAttribute('href', '/personas/new');
    expect(screen.getByRole('link', { name: 'Open Present' })).toHaveAttribute('href', '/present');
    expect(screen.getByRole('link', { name: 'Open Imagine' })).toHaveAttribute('href', '/imagine');
    expect(screen.getByRole('link', { name: 'Open Photo Clip' })).toHaveAttribute('href', '/present/quick');
    expect(screen.queryByRole('link', { name: 'Open Animate' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open Look' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your apps' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'More in the studio' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'All apps' })[0]).toHaveAttribute('href', '/apps');
    expect(screen.getAllByRole('link', { name: 'All studios' })[0]).toHaveAttribute('href', '/studios');
    expect(screen.getByRole('link', { name: 'Open Studios' })).toHaveAttribute('href', '/studios');
    expect(await screen.findByText('On this device')).toBeInTheDocument();
    expect(await screen.findByText('Nova is ready to play.')).toBeInTheDocument();
    expect(screen.getByText(/Finish setting up your studio/)).toBeInTheDocument();
    expect(screen.getByText('Connect a real model')).toBeInTheDocument();
    expect(screen.getByText('Add the voice helper')).toBeInTheDocument();
    expect(screen.getByText('Set up the video renderer')).toBeInTheDocument();
    expect(screen.queryByText('Memoir')).not.toBeInTheDocument();
  });

  it('shows a resume card for the most recent coach session', async () => {
    const conversation = makeConversation({ mode: 'coach', persona_id: 'persona-vera' });
    fetchMock = installFetchMock([
      { path: '/api/auth/status', body: makeAuthStatus() },
      { path: '/api/meta', body: makeMeta() },
      { path: '/api/personas', body: [makePersona({ id: 'persona-vera', name: 'Vera', mode: 'coach' })] },
      { path: '/api/voice/status', body: makeVoiceStatus({ configured: true, available: true, tts: true, stt: true, lipsync: true }) },
      { path: '/api/voices', body: { voices: [], default_voice: 'default' } },
      { path: '/api/live/transport', body: { mode: 'websocket' } },
      {
        path: '/api/conversations',
        body: [conversation],
      },
      {
        path: '/api/coach/sessions',
        body: [
          {
            id: 's1',
            persona_id: 'persona-vera',
            conversation_id: 'conv-1',
            scenario: {
              id: 'interview',
              title: 'Job interview rehearsal',
              description: '',
              level: 'B1',
              role: 'Hiring manager',
              rubric: [],
              starters: [],
            },
            created_at: '2026-01-15T10:00:00Z',
            completed_at: null,
            scorecard: null,
          },
        ],
      },
      { path: '/api/presenter/jobs', body: [] },
      { path: '/api/tasks', body: [] },
      {
        path: '/api/egress/policy',
        body: { destinations: [], allowlist: [], enabled: false, redact_cloud: false, receipts: [] },
      },
    ]);
    renderWithProviders(<HomeHarness />);
    expect(await screen.findByText('Practice · Job interview rehearsal')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue 5-min practice' })).toHaveAttribute(
      'href',
      '/practice/s/conv-1',
    );
  });

  it('picks the newest resume item across jobs, conversations, sessions and reminders', () => {
    const item = pickResumeItem({
      sessions: [],
      jobs: [
        {
          id: 'job-1',
          persona_id: 'p',
          title: 'Course intro',
          script: '',
          style: 'neutral',
          language: 'en',
          voice_id: 'default',
          status: 'ready',
          error: null,
          created_at: '2026-01-15T10:00:00Z',
          updated_at: '2026-01-15T10:00:00Z',
          video_url: null,
        },
      ],
      conversations: [
        makeConversation({ id: 'c-old', updated_at: '2026-01-14T10:00:00Z' }),
      ],
      reminders: [
        {
          id: 'task-1',
          kind: 'reminder',
          title: 'Call Acme',
          status: 'scheduled',
          due_at: '2026-01-16T09:00:00Z',
          acknowledged: false,
          created_at: '2026-01-14T09:00:00Z',
        },
      ],
    });
    expect(item?.workspace).toBe('reminder');
    expect(item?.title).toContain('Call Acme');
    const clip = pickResumeItem({
      sessions: [],
      jobs: [
        {
          id: 'job-1',
          persona_id: 'p',
          title: 'Course intro',
          script: '',
          style: 'neutral',
          language: 'en',
          voice_id: 'default',
          status: 'ready',
          error: null,
          created_at: '2026-01-15T10:00:00Z',
          updated_at: '2026-01-15T10:00:00Z',
          video_url: null,
        },
      ],
      conversations: [],
      reminders: [],
    });
    expect(clip?.to).toBe('/present/job-1');
    expect(pickResumeItem({ sessions: [], jobs: [], conversations: [], reminders: [] })).toBeNull();
  });
});
