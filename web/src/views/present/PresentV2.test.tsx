import { afterEach, describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import {
  makeAuthStatus,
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
import { PresentHome } from './PresentHome';
import { PresentStudio } from './PresentStudio';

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

const lyra = makePersona({
  id: 'persona-lyra',
  name: 'Lyra',
  mode: 'presenter',
  role_label: 'Presenter',
  photo_url: '/favicon.svg',
  enabled_jobs: ['present', 'talk'],
});

const show = {
  id: 'show-1',
  persona_id: 'persona-lyra',
  name: 'Weekly watercolour tips',
  template_id: 'weekly-update',
  voice_id: 'default',
  aspect: '9:16',
  captions: 'burned',
  language: 'en',
  style: 'neutral',
  brand_enabled: false,
  cadence_days: 7,
  created_at: '2026-01-15T10:00:00Z',
  updated_at: '2026-01-15T10:00:00Z',
};

const failedJob = makeRenderJob({
  id: 'job-failed',
  title: 'Week 2',
  status: 'failed',
  error: 'GPU busy',
  video_url: null,
  persona_id: 'persona-lyra',
});
const readyJob = makeRenderJob({
  id: 'job-ready',
  title: 'Week 1',
  status: 'ready',
  persona_id: 'persona-lyra',
});
const project = {
  id: 'project-1',
  persona_id: 'persona-lyra',
  name: 'Course launch',
  settings: { aspect: '16:9' },
  clips: [
    { job_id: 'job-ready', order_index: 0, job: readyJob },
    { job_id: 'job-failed', order_index: 1, job: failedJob },
  ],
  created_at: '2026-01-15T10:00:00Z',
  updated_at: '2026-01-15T10:00:00Z',
};

const baseRoutes = [
  { path: '/api/auth/status', body: makeAuthStatus() },
  { path: '/api/meta', body: makeMeta() },
  { path: '/api/personas', body: [lyra] },
  {
    path: '/api/voice/status',
    body: makeVoiceStatus({ configured: true, available: true, tts: true, stt: true, lipsync: true }),
  },
  { path: '/api/voices', body: { voices: [], default_voice: 'default' } },
  { path: '/api/live/transport', body: { mode: 'websocket' } },
  { path: '/api/conversations', body: [] },
  { path: '/api/presenter/styles', body: { styles: [{ id: 'neutral', name: 'Neutral', description: 'Clear.' }] } },
  { path: '/api/presenter/brand', body: { enabled: false, brand_name: '', tagline: '', accent_color: '#ff5f8f', overlay_available: true } },
  { path: '/api/presenter/scripts', body: [] },
  { path: '/api/presenter/jobs', body: [readyJob, failedJob] },
];

describe('Present v2 shows, projects and aspect variants', () => {
  it('shows Show episodes with reminders and an API-backed project view', async () => {
    let taskBody: unknown = null;
    let renameBody: unknown = null;
    fetchMock = installFetchMock([
      ...baseRoutes,
      { path: '/api/presenter/shows', body: [show] },
      { path: '/api/presenter/projects', body: [project] },
      {
        method: 'POST',
        path: '/api/tasks',
        body: (request: RecordedRequest) => {
          taskBody = request.body;
          return {
            id: 'task-1',
            title: 'New episode: Weekly watercolour tips',
            status: 'scheduled',
            due_at: '2026-01-22T10:00:00Z',
            acknowledged: false,
            created_at: '2026-01-15T10:00:00Z',
          };
        },
      },
      {
        method: 'POST',
        path: '/api/presenter/jobs/job-failed/retry',
        body: { ...failedJob, status: 'queued', error: null },
      },
      {
        method: 'PATCH',
        path: '/api/presenter/projects/project-1',
        body: (request: RecordedRequest) => {
          renameBody = request.body;
          return { ...project, name: 'Launch series' };
        },
      },
      { method: 'DELETE', path: '/api/presenter/projects/project-1', status: 204, body: undefined },
      { path: '/api/analytics/summary', body: { enabled: false, days: 30, total_events: 0, share_views: 0, embed_opens: 0, embed_messages: 0, live_calls: 0, call_seconds: 0, call_minutes: 0, top_questions: [], by_persona: [] } },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/present" element={<PresentHome />} />
          <Route path="/present/new" element={<div>Studio marker</div>} />
        </Routes>
      </Providers>,
      { route: '/present' },
    );
    const showsSection = await screen.findByRole('region', { name: 'Shows' });
    expect(within(showsSection).getByText('Weekly watercolour tips')).toBeInTheDocument();
    expect(within(showsSection).getByRole('link', { name: 'New episode' })).toHaveAttribute(
      'href',
      '/present/new?template=weekly-update&show=show-1',
    );
    await user.click(within(showsSection).getByRole('button', { name: 'Set reminder' }));
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.method === 'POST' && call.url === '/api/tasks')).toBe(true),
    );
    expect(String(taskBody)).toContain('New episode: Weekly watercolour tips');
    expect(await screen.findByText('Reminder created in Library')).toBeInTheDocument();

    const projectsSection = await screen.findByRole('region', { name: 'Clip projects' });
    expect(within(projectsSection).getByText('Course launch')).toBeInTheDocument();
    expect(within(projectsSection).getByRole('link', { name: 'Week 1' })).toHaveAttribute('href', '/present/job-ready');
    expect(within(projectsSection).getByText('Failed')).toBeInTheDocument();
    await user.click(within(projectsSection).getByRole('button', { name: 'Retry' }));
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.method === 'POST' && call.url === '/api/presenter/jobs/job-failed/retry')).toBe(true),
    );
    const rename = within(projectsSection).getByLabelText('Rename Course launch');
    fireEvent.change(rename, { target: { value: 'Launch series' } });
    fireEvent.blur(rename);
    await waitFor(() => expect(String(renameBody)).toContain('Launch series'));
    expect(within(projectsSection).getByRole('link', { name: 'Add another clip' })).toHaveAttribute(
      'href',
      '/present/new?project=project-1',
    );
    await user.click(within(projectsSection).getByRole('button', { name: 'Delete project' }));
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.method === 'DELETE' && call.url === '/api/presenter/projects/project-1')).toBe(true),
    );
  });

  it('queues 16:9 and 9:16 variants from one script when requested', async () => {
    let variantBody: unknown = null;
    fetchMock = installFetchMock([
      ...baseRoutes,
      { path: '/api/presenter/jobs', body: [] },
      { path: '/api/analytics/summary', body: { enabled: false, days: 30, total_events: 0, share_views: 0, embed_opens: 0, embed_messages: 0, live_calls: 0, call_seconds: 0, call_minutes: 0, top_questions: [], by_persona: [] } },
      {
        method: 'POST',
        path: '/api/presenter/jobs/variants',
        body: (request: RecordedRequest) => {
          variantBody = request.body;
          return [
            makeRenderJob({ id: 'job-wide', title: 'Welcome (16:9)', aspect: '16:9', status: 'queued' }),
            makeRenderJob({ id: 'job-tall', title: 'Welcome (9:16)', aspect: '9:16', status: 'queued' }),
          ];
        },
      },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/present/new" element={<PresentStudio pollIntervalMs={20} />} />
          <Route path="/present/:clipId" element={<div>Clip marker</div>} />
        </Routes>
      </Providers>,
      { route: '/present/new?template=course-intro' },
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Turn a script into a talking head video' }),
    ).toBeInTheDocument();
    const scriptField = screen.getByLabelText('Script') as HTMLTextAreaElement;
    await waitFor(() => expect(scriptField.value).toContain('Welcome to the course.'));
    await user.click(screen.getByRole('button', { name: /Next: Presenter/ }));
    await user.click(screen.getByRole('button', { name: /Next: Preview & render/ }));
    await user.click(screen.getByRole('checkbox', { name: /Also create the other aspect/ }));
    await user.click(screen.getByRole('button', { name: 'Render full clip' }));
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.method === 'POST' && call.url === '/api/presenter/jobs/variants')).toBe(true),
    );
    const body = String(variantBody);
    expect(body).toContain('"aspects":["16:9","9:16"]');
    expect(body).toContain('"persona_id":"persona-lyra"');
    expect(body).toContain('"script":"Welcome to the course.');
  });
});
