import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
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
import { ClipResult } from './ClipResult';
import {
  addClipToProject,
  clearPresentProject,
  countWords,
  estimateSeconds,
  formatDuration,
  loadPresentProject,
  startPresentProject,
  titleFromScript,
} from './presentUtils';

let fetchMock: FetchMock | null = null;
afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
  window.localStorage.clear();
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

const lyra = makePersona({
  id: 'persona-lyra',
  name: 'Lyra',
  mode: 'presenter',
  tagline: 'Presenter and video scripts',
  photo_url: '/favicon.svg',
});

const meta = makeMeta();
const voiceStatus = makeVoiceStatus({
  configured: true,
  available: true,
  stt: true,
  tts: true,
  lipsync: true,
});
const brand = {
  enabled: false,
  brand_name: '',
  tagline: '',
  accent_color: '#ff5d8f',
  overlay_available: true,
};
const styles = {
  styles: [
    { id: 'neutral', name: 'Neutral', description: 'Clear and natural.' },
    { id: 'warm', name: 'Warm', description: 'Friendly and close.' },
  ],
};

const commonRoutes = [
  { path: '/api/auth/status', body: makeAuthStatus() },
  { path: '/api/meta', body: meta },
  { path: '/api/personas', body: [lyra] },
  { path: '/api/voice/status', body: voiceStatus },
  { path: '/api/voices', body: { voices: [{ id: 'default', name: 'Studio default', languages: ['en'], clone: false }], default_voice: 'default' } },
  { path: '/api/live/transport', body: { mode: 'websocket' } },
  { path: '/api/conversations', body: [] },
  { path: '/api/presenter/styles', body: styles },
  { path: '/api/presenter/brand', body: brand },
  { path: '/api/presenter/scripts', body: [] },
  { path: '/api/presenter/jobs', body: [] },
];

describe('present utilities', () => {
  it('estimates words, duration and titles from scripts', () => {
    expect(countWords('one two three')).toBe(3);
    expect(countWords('   ')).toBe(0);
    expect(estimateSeconds('one two three')).toBe(1);
    expect(formatDuration(0)).toBe('0s');
    expect(formatDuration(42)).toBe('42s');
    expect(formatDuration(125)).toBe('2m 5s');
    expect(titleFromScript('Welcome to the watercolour course. Today we start.')).toContain('Welcome to the watercolour course');
    expect(titleFromScript('')).toBe('Presenter clip');
  });

  it('tracks a client-side clip project in localStorage', () => {
    clearPresentProject();
    expect(loadPresentProject()).toBeNull();
    const project = startPresentProject('Course launch');
    addClipToProject('job-1', project.title);
    addClipToProject('job-2', project.title);
    const loaded = loadPresentProject();
    expect(loaded?.jobIds).toEqual(['job-1', 'job-2']);
    expect(loaded?.title).toBe('Course launch');
  });
});

describe('PresentHome', () => {
  it('shows templates, clips across personas, saved scripts and draft-only setup', async () => {
    const jobs = [
      makeRenderJob({ id: 'job-1', title: 'Course intro', status: 'ready', persona_id: 'persona-lyra' }),
      makeRenderJob({
        id: 'job-2',
        title: 'Broken render',
        status: 'failed',
        error: 'GPU busy',
        persona_id: 'persona-nova',
        video_url: null,
      }),
    ];
    fetchMock = installFetchMock([
      ...commonRoutes.filter(
        (route) =>
          route.path !== '/api/presenter/jobs' &&
          route.path !== '/api/voice/status' &&
          route.path !== '/api/presenter/scripts',
      ),
      {
        path: '/api/voice/status',
        body: makeVoiceStatus({ configured: true, available: false, tts: false, stt: false, lipsync: false }),
      },
      { path: '/api/presenter/jobs', body: jobs },
      {
        method: 'POST',
        path: '/api/presenter/jobs/job-2/retry',
        body: { ...jobs[1], status: 'queued', error: null },
      },
      { method: 'DELETE', path: /^\/api\/presenter\/jobs\/.+/, status: 204, body: undefined },
      {
        path: '/api/presenter/scripts',
        body: [
          {
            id: 'script-1',
            persona_id: 'persona-lyra',
            title: 'Launch notes',
            script: 'Hello and welcome to the launch.',
            style: 'neutral',
            language: 'en',
            voice_id: 'default',
            created_at: '2026-01-15T10:00:00Z',
          },
        ],
      },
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
    expect(
      await screen.findByRole('heading', { level: 1, name: /Turn a script into a talking head video/ }),
    ).toBeInTheDocument();
    expect(screen.getByText('Draft-only mode')).toBeInTheDocument();
    expect(
      screen
        .getAllByRole('link', { name: /Course intro/ })
        .some((link) => link.getAttribute('href') === '/present/new?template=course-intro'),
    ).toBe(true);
    expect((await screen.findAllByText('Course intro')).length).toBeGreaterThan(0);
    expect(screen.getByText('Broken render')).toBeInTheDocument();
    expect(screen.getByText('GPU busy')).toBeInTheDocument();
    expect(await screen.findByText('Launch notes')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Retry' })[0]);
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.url === '/api/presenter/jobs/job-2/retry')).toBe(true),
    );
    await user.click(screen.getAllByRole('button', { name: 'Remove' })[0]);
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.method === 'DELETE')).toBe(true),
    );
    await user.click(screen.getByRole('button', { name: 'Continue script' }));
    expect(await screen.findByText('Studio marker')).toBeInTheDocument();
  });
});

describe('PresentStudio', () => {
  it('walks script → presenter → preview and renders a job with retry handling', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview-url');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const createdJob = makeRenderJob({ id: 'job-new', title: 'Course intro', status: 'rendering', video_url: null });
    const readyJob = makeRenderJob({ id: 'job-new', title: 'Course intro', status: 'ready' });
    let created = false;
    fetchMock = installFetchMock([
      ...commonRoutes.filter((route) => route.path !== '/api/presenter/jobs'),
      { path: '/api/presenter/jobs', body: () => (created ? [readyJob] : []) },
      {
        method: 'POST',
        path: '/api/presenter/draft',
        body: { script: 'Drafted by the studio for a short welcome.' },
      },
      {
        method: 'POST',
        path: '/api/presenter/preview',
        body: { ok: true },
      },
      {
        method: 'POST',
        path: '/api/presenter/jobs',
        body: () => {
          created = true;
          return createdJob;
        },
      },
      {
        method: 'PUT',
        path: '/api/presenter/brand',
        body: { ...brand, brand_name: 'Atelier', enabled: true },
      },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/present/new" element={<PresentStudio pollIntervalMs={20} />} />
        </Routes>
      </Providers>,
      { route: '/present/new?template=course-intro' },
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Turn a script into a talking head video' }),
    ).toBeInTheDocument();
    const scriptField = screen.getByLabelText('Script') as HTMLTextAreaElement;
    await waitFor(() => expect(scriptField.value).toContain('Welcome to the course.'));
    expect(screen.getAllByText(/words · about/).length).toBeGreaterThan(0);

    await user.type(screen.getByLabelText('Brief'), 'A short course welcome');
    await user.click(screen.getByRole('button', { name: 'Draft my script' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Script')).toHaveValue('Drafted by the studio for a short welcome.'),
    );
    await user.click(screen.getByRole('button', { name: 'Polish' }));
    await waitFor(() =>
      expect(fetchMock!.calls.filter((call) => call.url === '/api/presenter/draft')).toHaveLength(2),
    );

    await user.click(screen.getByRole('button', { name: /Next: Presenter/ }));
    expect(await screen.findByRole('heading', { name: 'Who is on camera, and how?' })).toBeInTheDocument();
    expect(screen.getByLabelText("Who's helping?")).toHaveValue('persona-lyra');
    await user.click(screen.getByText('Brand kit'));
    await user.click(screen.getByRole('button', { name: /Save brand kit/ }));
    await waitFor(() => expect(screen.getByText('Brand kit saved')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /Next: Preview/ }));

    expect(await screen.findByRole('heading', { name: 'Check the shot, then render.' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Preview 3 seconds' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Lyra 3-second presenter preview')).toHaveAttribute('src', 'blob:preview-url'),
    );

    await user.click(screen.getByRole('button', { name: 'Render full clip' }));
    await waitFor(() => expect(screen.getByRole('link', { name: /Open clip/ })).toBeInTheDocument());
    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(fetchMock.calls.some((call) => call.method === 'POST' && call.url === '/api/presenter/jobs')).toBe(true);
    const jobPost = fetchMock.calls.find((call) => call.method === 'POST' && call.url === '/api/presenter/jobs');
    expect(JSON.parse(String(jobPost!.body))).toMatchObject({
      persona_id: 'persona-lyra',
      aspect: '16:9',
      captions: 'burned',
    });
  });

  it('supports script translation, segment translation and per-segment preview', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:segment-preview');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    let translateBody: unknown = null;
    let previewBody: unknown = null;
    fetchMock = installFetchMock([
      ...commonRoutes,
      {
        method: 'POST',
        path: '/api/presenter/segments',
        body: {
          segments: [
            { index: 0, text: 'First part', characters: 10, est_seconds: 2 },
            { index: 1, text: 'Second part', characters: 11, est_seconds: 3 },
          ],
          total_seconds: 5,
          words_per_minute: 150,
        },
      },
      {
        method: 'POST',
        path: '/api/presenter/segments/translate',
        body: { segments: ['First part RU', 'Second part RU'], target_language: 'ru' },
      },
      {
        method: 'POST',
        path: '/api/presenter/translate',
        body: (request: RecordedRequest) => {
          translateBody = request.body;
          return { text: 'Translated full script', target_language: 'ru' };
        },
      },
      {
        method: 'POST',
        path: '/api/presenter/preview',
        body: (request: RecordedRequest) => {
          previewBody = request.body;
          return { ok: true };
        },
      },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/present/new" element={<PresentStudio pollIntervalMs={20} />} />
        </Routes>
      </Providers>,
      { route: '/present/new?template=course-intro' },
    );
    await screen.findByRole('heading', { level: 1, name: 'Turn a script into a talking head video' });
    const scriptField = (await screen.findByRole('textbox', { name: 'Script' })) as HTMLTextAreaElement;
    await waitFor(() => expect(scriptField.value).toContain('Welcome to the course.'));

    await user.click(screen.getByText('Translate & dub'));
    await user.type(screen.getByLabelText('Glossary (optional)'), 'Avatar=Avatar RU');
    await user.click(screen.getByRole('button', { name: 'Translate script' }));
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Script' })).toHaveValue('Translated full script'),
    );
    expect(String(translateBody)).toContain('"target_language":"ru"');
    expect(String(translateBody)).toContain('Avatar=');

    await user.click(screen.getByText('More options: timing & segments'));
    await user.click(screen.getByRole('button', { name: 'Check timing & segments' }));
    expect(await screen.findByDisplayValue('First part')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Second part')).toBeInTheDocument();
    expect(screen.getByText(/Segment 1/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Translate segments' }));
    expect(await screen.findByDisplayValue('First part RU')).toBeInTheDocument();
    expect(screen.getByDisplayValue('First part RU')).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: 'Preview segment' })[0]);
    expect(await screen.findByLabelText('Lyra segment 1 preview')).toHaveAttribute(
      'src',
      'blob:segment-preview',
    );
    expect(String(previewBody)).toContain('First part RU');
    expect(String(previewBody)).toContain('"full":true');
    expect(fetchMock!.calls.some((call) => call.url === '/api/presenter/segments/translate')).toBe(true);
  });

    it('stays draft-only without a renderer and saves the script', async () => {
    fetchMock = installFetchMock([
      ...commonRoutes.filter((route) => route.path !== '/api/voice/status'),
      {
        path: '/api/voice/status',
        body: makeVoiceStatus({ configured: false, available: false, lipsync: false, tts: false, stt: false }),
      },
      {
        method: 'POST',
        path: '/api/presenter/scripts',
        body: {
          id: 'script-new',
          persona_id: 'persona-lyra',
          title: 'Welcome to the course',
          script: 'Welcome to the course.',
          style: 'neutral',
          language: 'en',
          voice_id: 'default',
          created_at: '2026-01-15T10:00:00Z',
        },
      },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/present/new" element={<PresentStudio pollIntervalMs={20} />} />
        </Routes>
      </Providers>,
      { route: '/present/new?template=course-intro' },
    );
    await screen.findByRole('heading', { level: 1, name: 'Turn a script into a talking head video' });
    await user.click(screen.getByRole('button', { name: /Next: Presenter/ }));
    expect(await screen.findByText(/Renderer not connected/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Next: Preview/ }));
    expect(await screen.findByText('Draft-only mode')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Render full clip' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Save script draft/ }));
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.method === 'POST' && call.url === '/api/presenter/scripts')).toBe(true),
    );
  });
});

describe('ClipResult', () => {
  it('shows player actions, provenance manifest and project handoff for a ready clip', async () => {
    const job = makeRenderJob({
      id: 'job-1',
      title: 'Course intro',
      status: 'ready',
      persona_id: 'persona-lyra',
      thumbnail_url: '/api/presenter/jobs/job-1/thumbnail',
      video_url: '/api/presenter/jobs/job-1/video',
      script: 'Welcome to the course.',
    });
    fetchMock = installFetchMock([
      ...commonRoutes,
      { path: '/api/presenter/jobs/job-1', body: job },
      { path: '/api/presenter/jobs/job-1/provenance', body: { label: 'AI-generated', generated_at: '2026-01-15T10:00:00Z', app: { name: 'Avatar', version: '0.1.0' }, persona: { id: 'persona-lyra', name: 'Lyra', mode: 'presenter', language: 'en' }, photo: { present: true, sha256: 'abc' }, voice: { type: 'preset', voice_id: 'default', consent: null }, memory: { count: 0 }, renders: { total: 1, ready: 1 }, shares: { active_render_links: 0 }, models: {}, tools: {}, audit: { tail_hash: null, verified: true }, content_id: 'content-1', signature: { alg: 'ed25519', key_id: 'key-1', value: 'sig' }, render: { job_id: 'job-1', title: 'Course intro', status: 'ready', style: 'neutral', language: 'en', script_sha256: 'hash', characters: 20, created_at: '2026-01-15T10:00:00Z', watermark_token: 'wm-1' } } },
      { path: '/api/presenter/jobs/job-1/subtitles?format=srt', body: {} },
      { path: '/api/shares', body: [] },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/present/:clipId" element={<ClipResult pollIntervalMs={20} />} />
          <Route path="/present/new" element={<div>Studio marker</div>} />
        </Routes>
      </Providers>,
      { route: '/present/job-1' },
    );
    expect(await screen.findByRole('heading', { name: 'Course intro' })).toBeInTheDocument();
    expect(screen.getByLabelText('Lyra presenter clip')).toHaveAttribute(
      'src',
      '/api/presenter/jobs/job-1/video',
    );
    const downloadMp4 = screen.getByRole('link', { name: 'Download MP4' });
    expect(downloadMp4).toHaveAttribute('href', '/api/presenter/jobs/job-1/video');
    expect(screen.getByRole('link', { name: 'Download thumbnail' })).toHaveAttribute(
      'href',
      '/api/presenter/jobs/job-1/thumbnail',
    );
    expect(screen.getByRole('button', { name: /Make another like this/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Verify provenance' }));
    expect(await screen.findByRole('dialog', { name: 'Verify provenance' })).toBeInTheDocument();
    expect(await screen.findByText('wm-1')).toBeInTheDocument();
    expect(screen.getByText('Verified')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close' }));

    await user.click(screen.getByRole('button', { name: 'Add another clip' }));
    expect(await screen.findByText('Studio marker')).toBeInTheDocument();
    expect(loadPresentProject()?.jobIds).toContain('job-1');
  });

  it('shows a failed render with retry', async () => {
    const failed = makeRenderJob({
      id: 'job-bad',
      title: 'Failed clip',
      status: 'failed',
      error: 'GPU busy',
      video_url: null,
    });
    fetchMock = installFetchMock([
      ...commonRoutes,
      { path: '/api/presenter/jobs/job-bad', body: failed },
    ]);
    renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/present/:clipId" element={<ClipResult pollIntervalMs={20} />} />
        </Routes>
      </Providers>,
      { route: '/present/job-bad' },
    );
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Render failed');
    expect(within(alert).getByRole('button', { name: 'Retry render' })).toBeInTheDocument();
  });
});
