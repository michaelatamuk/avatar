import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { CareRunner } from './CareRunner';
import { DocentStudio } from './DocentStudio';
import { MemoirChapter } from './MemoirChapter';
import { MemoirHome } from './MemoirHome';
import { MemoirLegacySettings } from './MemoirLegacySettings';
import { MemoirRecord } from './MemoirRecord';
import { StorybookStudio } from './StorybookStudio';
import { StudiosView } from './StudiosView';
import { STUDIO_CATALOG } from './studioCatalog';
import { SharePage } from '../../components/SharePage';

vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn(async () => 'data:image/png;base64,QR') },
}));

let fetchMock: FetchMock | null = null;

beforeEach(() => {
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:studio-test'),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    value: vi.fn(),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn(async () => undefined) },
    configurable: true,
  });
});

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const chapterOne = {
  id: 'ch-1',
  prompt: 'What was your first job?',
  title: 'First job',
  order: 0,
  transcript: 'I worked at the bakery.',
  story: '',
  created_at: '2026-01-15T10:00:00Z',
  kind: 'real_recording',
  synthetic_answers: false,
  has_audio: true,
  audio_filename: 'recording.wav',
  audio_content_type: 'audio/wav',
  audio_bytes: 100,
  audio_seconds: 12,
  duration_seconds: 12,
  transcript_status: 'typed',
  transcript_source: 'typed',
  photos: [
    {
      filename: 'photo-1.png',
      content_type: 'image/png',
      bytes: 10,
      caption: 'The bakery on Main Street',
      added_at: '2026-01-15T10:00:00Z',
      index: 0,
    },
  ],
};

const chapterTwo = {
  ...chapterOne,
  id: 'ch-2',
  prompt: 'Tell me about the garden.',
  title: 'The garden',
  order: 1,
  has_audio: false,
  duration_seconds: 0,
  transcript_status: 'none' as const,
  photos: [],
};

const prompts = {
  week: '2026-W03',
  index: 1,
  total: 3,
  prompt: 'What is your earliest memory of home?',
  next_prompts: ['Who taught you something you still use?'],
  all_prompts: [],
};

const settings = {
  synthetic_answers_consent: false,
  executor: { name: '', relationship: '', contact: '', authority_confirmed: false },
  next_of_kin: { name: '', relationship: '', contact: '' },
  retention_years: 10,
  family_default: 'real_recording',
};

const estate = {
  trigger: 'none',
  posthumous_playback_enabled: false,
  retention_years: 10,
  executor_name: '',
  executor_contact: '',
  trusted_contact_name: '',
  trusted_contact_contact: '',
  documented_instruction: '',
  labels: {
    real_recording: 'Real recording (original voice)',
    generated_in_style: 'Generated in style - synthetic, not the real recording',
  },
  consequences: {
    posthumous_off: 'Nothing plays after death unless you turn this on and record a verified executor.',
    posthumous_on: 'After the recorded trigger, your verified executor or next of kin can open your chapters.',
    real_recording: 'Family hears your own recorded voice.',
    generated_in_style: 'Family hears a synthetic voice generated in your style, always labelled as not the real recording.',
  },
};

const storyOne = {
  id: 'story-1',
  title: 'Mia and the Bedtime Story',
  theme: 'bedtime',
  theme_title: 'Bedtime',
  child_name: 'Mia',
  lesson: 'small steps count',
  lines: ['Once upon a time, Mia watched the moon.', 'Goodnight, Mia.'],
  created_at: '2026-01-15T10:00:00Z',
  illustration: {
    kind: 'illustrated_child_avatar',
    cloned_child_face: false,
    note: 'Abstract illustration generated locally; child photos are never accepted.',
  },
  narration: null,
};

const narration = {
  id: 'narr-1',
  duration_ms: 2000,
  lines: [
    {
      text: 'Once upon a time, Mia watched the moon.',
      start_ms: 0,
      end_ms: 2000,
      words: [
        { word: 'Once', start_ms: 0, end_ms: 400 },
        { word: 'Mia', start_ms: 400, end_ms: 900 },
      ],
    },
  ],
  label: 'AI-generated narration in the consented parent voice',
  audio_url: '/api/storybook/narrations/narr-1/audio',
};

const pack = {
  id: 'main',
  title: 'Old Town Docent',
  venue: 'Old Town Hall',
  curator_name: 'Dr Curator',
  fictional_label: 'Fictional AI docent - not real staff or a real person',
  ai_disclosure: 'Answers come only from a curator-approved corpus and always show their sources.',
  offline_lan: true,
};

const pendingItem = {
  id: 'item-1',
  question: 'Who painted the ceiling?',
  answer: 'A local artist.',
  source_title: 'Unreviewed note',
  source_url: '',
  curator_name: 'Volunteer',
  approved: false,
  approved_by: null as string | null,
  approved_at: null as string | null,
  created_at: '2026-01-15T10:00:00Z',
};

const approvedItem = {
  ...pendingItem,
  id: 'item-2',
  question: 'When was the tower built?',
  answer: 'The tower was built in 1890.',
  source_title: 'Curator guide',
  source_url: 'https://example.test/guide',
  curator_name: 'Dr Curator',
  approved: true,
  approved_by: 'Dr Curator',
  approved_at: '2026-01-15T11:00:00Z',
};

const entry = {
  pack_id: 'main',
  entry_path: '/docent/main',
  entry_url: 'https://museum.example.test/docent/main',
  qr_payload: 'https://museum.example.test/docent/main',
  nfc_ndef_record: { tnf: 1, type: 'U', payload: 'https://museum.example.test/docent/main' },
  offline_lan: true,
  fictional_character_label: pack.fictional_label,
  ai_label: 'AI-generated',
};

const reminTheme = {
  id: 'childhood',
  title: 'Childhood',
  prompts: ['What games did you love as a child?', 'Who lived on your street?'],
  music_hint: 'A song from their school years',
};

const reminHandoff = {
  id: 'remin-1',
  theme: 'childhood',
  theme_title: 'Childhood',
  created_at: '2026-01-15T10:00:00Z',
  staff_name: 'Nurse Lee',
  prompts: reminTheme.prompts,
  music_title: 'Blue Skies',
  photo_present: false,
  photo_bytes: 0,
  transcript_retained: false,
  transcript_preview: null,
  usage: { words: 2, characters: 10 },
  handoff_notes: null,
  stats: { sessions_total: 1 },
  handoff: {
    to: 'Nurse Lee',
    summary: 'Reminiscence session on Childhood with 2 prompts.',
    retention: 'usage stats only; transcript not stored',
    camera_recording: false,
    follow_up: 'Offer a quiet break and ask what the resident would like to do next.',
    notes: 'Calm mood',
    notes_stored: false,
  },
};

describe('Studios shelf', () => {
  it('lists all 28 studios as available destinations with unique ids', () => {
    expect(STUDIO_CATALOG).toHaveLength(28);
    expect(new Set(STUDIO_CATALOG.map((studio) => studio.id)).size).toBe(28);
    expect(STUDIO_CATALOG.every((studio) => studio.status === 'available')).toBe(true);
    expect(STUDIO_CATALOG.every((studio) => Boolean(studio.to && studio.actionKey))).toBe(true);
  });

  it('groups built and planned studios by category and keeps Other tools and Labs links', () => {
    const { container } = renderWithProviders(<StudiosView />);
    expect(screen.getByRole('heading', { name: 'Longer projects, one shelf' })).toBeInTheDocument();
    for (const heading of [
      'Stage & Play',
      'Stories & Memory',
      'Work, Learning & Commerce',
      'Access & Trust',
      '3D & Venues',
    ]) {
      expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
    }
    expect(container.querySelectorAll('[data-studio]')).toHaveLength(28);
    expect(container.querySelectorAll('[data-status="available"]')).toHaveLength(28);
    expect(container.querySelectorAll('[data-status="planned"]')).toHaveLength(0);
    expect(screen.queryByText('Planned studio')).not.toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'Open Memoir Studio' })).toHaveAttribute(
      'href',
      '/studios/memoir',
    );
    expect(screen.getByRole('link', { name: 'Open Storybook Studio' })).toHaveAttribute(
      'href',
      '/studios/storybook',
    );
    expect(screen.getByRole('link', { name: 'Open Practice Studio' })).toHaveAttribute(
      'href',
      '/practice',
    );
    expect(screen.getByRole('link', { name: 'Open Dub Studio' })).toHaveAttribute(
      'href',
      '/studios/dub',
    );
    expect(screen.getByRole('link', { name: 'Open Lesson Studio' })).toHaveAttribute(
      'href',
      '/studios/lesson',
    );
    expect(screen.getByRole('link', { name: 'Open Podcast Studio' })).toHaveAttribute(
      'href',
      '/studios/podcast',
    );
    expect(screen.getByRole('link', { name: 'Open Curator Docent' })).toHaveAttribute('href', '/studios/docent');
    expect(screen.getByRole('link', { name: 'Open session runner' })).toHaveAttribute('href', '/studios/care');
    expect(screen.queryByRole('link', { name: 'Open Other tools' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open Labs & API' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Back to Talk & Play' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Not Avatar features/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Coming soon/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Music Video Studio' })).toHaveAttribute(
      'href',
      '/studios/music-video',
    );
    expect(screen.getByRole('link', { name: 'Open Tabletop Studio' })).toHaveAttribute(
      'href',
      '/studios/tabletop',
    );
    expect(screen.getByRole('link', { name: 'Open Storyboard Studio' })).toHaveAttribute(
      'href',
      '/studios/storyboard',
    );
    expect(screen.getByRole('link', { name: 'Open Family Archive' })).toHaveAttribute(
      'href',
      '/studios/archive',
    );
    expect(screen.getByRole('link', { name: 'Open Audio Description Studio' })).toHaveAttribute(
      'href',
      '/studios/audio-description',
    );
    expect(screen.getByRole('link', { name: 'Open Karaoke Studio' })).toHaveAttribute(
      'href',
      '/studios/karaoke',
    );
    expect(screen.getByRole('link', { name: 'Open Exhibit Studio' })).toHaveAttribute(
      'href',
      '/studios/exhibit',
    );
    expect(screen.getByRole('link', { name: 'Open Shorts Studio' })).toHaveAttribute(
      'href',
      '/studios/shorts',
    );
    expect(screen.getByRole('link', { name: 'Open Documentary Studio' })).toHaveAttribute(
      'href',
      '/studios/documentary',
    );
    expect(screen.getByRole('link', { name: 'Open Visual Novel Studio' })).toHaveAttribute(
      'href',
      '/studios/visual-novel',
    );
    expect(screen.getByRole('link', { name: 'Open Language Studio' })).toHaveAttribute(
      'href',
      '/studios/language',
    );
    expect(screen.getByRole('link', { name: 'Open Briefing Studio' })).toHaveAttribute(
      'href',
      '/studios/briefing',
    );
    expect(screen.getByRole('link', { name: 'Open Media Desk Studio' })).toHaveAttribute(
      'href',
      '/studios/provenance',
    );
    expect(screen.getByRole('link', { name: 'Open Access Studio' })).toHaveAttribute(
      'href',
      '/studios/access',
    );
    expect(screen.getByRole('link', { name: 'Open Lookbook Studio' })).toHaveAttribute(
      'href',
      '/studios/lookbook',
    );
    expect(screen.getByRole('link', { name: 'Open Campaign Studio' })).toHaveAttribute(
      'href',
      '/studios/campaign',
    );
    expect(screen.getByRole('link', { name: 'Open Live Show Studio' })).toHaveAttribute(
      'href',
      '/studios/live-show',
    );
    expect(screen.getByRole('link', { name: 'Open Venue Studio' })).toHaveAttribute(
      'href',
      '/studios/venue',
    );
    expect(screen.getByRole('link', { name: 'Open Puppet Theater' })).toHaveAttribute(
      'href',
      '/studios/puppet',
    );
    expect(screen.getByRole('link', { name: 'Open Choreo Studio' })).toHaveAttribute(
      'href',
      '/studios/choreo',
    );
  });

  it('filters studios by category and search through URL state', async () => {
    const { unmount } = renderWithProviders(<StudiosView />, {
      route: '/studios?category=access-trust',
    });
    expect(screen.getByRole('heading', { name: 'Access & Trust' })).toBeInTheDocument();
    expect(screen.getByText('Access Studio')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open Memoir Studio' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Access & Trust/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    unmount();

    const { user } = renderWithProviders(<StudiosView />, { route: '/studios' });
    await user.click(screen.getByRole('button', { name: /Stage & Play/ }));
    expect(screen.getByRole('heading', { name: 'Stage & Play' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Music Video Studio' })).toHaveAttribute(
      'href',
      '/studios/music-video',
    );
    expect(screen.queryByRole('link', { name: 'Open Memoir Studio' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /All studios/ }));
    await user.type(screen.getByLabelText('Search studios'), 'memoir');
    expect(screen.getByRole('link', { name: 'Open Memoir Studio' })).toHaveAttribute(
      'href',
      '/studios/memoir',
    );
    expect(screen.queryByText('Music Video Studio')).not.toBeInTheDocument();
  });
});

describe('Memoir Studio shelf', () => {
  it('shows the weekly prompt, chapters, reorders, deletes and exports with progress', async () => {
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    let orderBody: unknown = null;
    fetchMock = installFetchMock([
      { path: '/api/memoir/prompts', body: prompts },
      {
        path: '/api/memoir/sessions',
        body: () => ({ sessions: [chapterTwo, chapterOne] }),
      },
      {
        method: 'PUT',
        path: '/api/memoir/sessions/order',
        body: (request: RecordedRequest) => {
          orderBody = request.body;
          return { sessions: [{ ...chapterTwo, order: 0 }, { ...chapterOne, order: 1 }] };
        },
      },
      { method: 'DELETE', path: '/api/memoir/sessions/ch-1', status: 204, body: undefined },
      {
        method: 'POST',
        path: '/api/memoir/export/jobs',
        body: {
          id: 'job-1',
          format: 'zip',
          status: 'queued',
          error: null,
          bytes: 0,
          filename: null,
          media_type: null,
          created_at: '2026-01-15T10:00:00Z',
          updated_at: '2026-01-15T10:00:00Z',
          download_url: null,
        },
      },
      {
        path: '/api/memoir/export/jobs/job-1',
        body: {
          id: 'job-1',
          format: 'zip',
          status: 'ready',
          error: null,
          bytes: 900,
          filename: 'memoir-pack.zip',
          media_type: 'application/zip',
          created_at: '2026-01-15T10:00:00Z',
          updated_at: '2026-01-15T10:00:00Z',
          download_url: '/api/memoir/export/jobs/job-1/download',
        },
      },
      { path: '/api/memoir/export/jobs/job-1/download', body: 'zipbytes' },
    ]);
    const { user } = renderWithProviders(
      <Routes>
        <Route path="/studios/memoir" element={<MemoirHome />} />
      </Routes>,
      { route: '/studios/memoir' },
    );
    expect(
      await screen.findByRole('heading', { name: 'What is your earliest memory of home?' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Prompt 1 of 3/)).toBeInTheDocument();
    const chapters = screen.getByRole('region', { name: 'Chapters' });
    const rows = within(chapters).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('First job');
    expect(rows[0]).toHaveTextContent('Real recording · 12s');
    expect(rows[0]).toHaveTextContent('1 photo');
    expect(rows[0]).toHaveTextContent('Transcript: typed');
    expect(rows[1]).toHaveTextContent('Typed chapter · no recording');

    await user.click(within(chapters).getByRole('button', { name: 'Move First job down' }));
    await waitFor(() => expect(String(orderBody)).toContain('"ids":["ch-2","ch-1"]'));

    await user.click(screen.getByRole('button', { name: 'Audiobook pack (ZIP)' }));
    expect(await screen.findByText(/Export ready — memoir-pack.zip is downloading/)).toBeInTheDocument();
    expect(clickSpy).toHaveBeenCalled();
    expect(fetchMock.calls.some((call) => call.url === '/api/memoir/export/jobs/job-1/download')).toBe(true);

    const firstRow = within(chapters)
      .getAllByRole('listitem')
      .find((row) => row.textContent?.includes('First job'));
    expect(firstRow).toBeTruthy();
    await user.click(within(firstRow!).getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(
        fetchMock!.calls.some((call) => call.method === 'DELETE' && call.url === '/api/memoir/sessions/ch-1'),
      ).toBe(true),
    );
    expect(screen.getByRole('link', { name: 'Open Legacy settings' })).toHaveAttribute(
      'href',
      '/studios/memoir/legacy',
    );
  });

  it('shows the empty state copy when the book has no chapters', async () => {
    fetchMock = installFetchMock([
      { path: '/api/memoir/prompts', body: prompts },
      { path: '/api/memoir/sessions', body: { sessions: [] } },
    ]);
    renderWithProviders(
      <Routes>
        <Route path="/studios/memoir" element={<MemoirHome />} />
      </Routes>,
      { route: '/studios/memoir' },
    );
    expect(await screen.findByText('Your book starts with one story.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Record your first memory' })).toHaveAttribute(
      'href',
      '/studios/memoir/record',
    );
  });
});

describe('Memoir record flow', () => {
  it('gates recording behind consent and supports typing instead', async () => {
    fetchMock = installFetchMock([
      {
        method: 'POST',
        path: '/api/memoir/sessions',
        body: { ...chapterOne, id: 'ch-new', title: 'The river' },
      },
    ]);
    const { user } = renderWithProviders(
      <Routes>
        <Route path="/studios/memoir/record" element={<MemoirRecord />} />
        <Route path="/studios/memoir/:chapterId" element={<div>Chapter page marker</div>} />
      </Routes>,
      { route: '/studios/memoir/record' },
    );
    expect(screen.getByRole('heading', { name: 'Before your first recording' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue to record' })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /I understand how my recording is saved/ }));
    expect(screen.getByRole('button', { name: 'Continue to record' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Type instead' }));
    const memory = screen.getByLabelText('Your memory');
    await user.type(memory, 'We swam in the river every summer.');
    await user.click(screen.getByRole('button', { name: 'Continue to review' }));
    await user.type(screen.getByLabelText('Chapter title'), 'The river');
    await user.click(screen.getByRole('button', { name: 'Save chapter' }));
    expect(await screen.findByText('Chapter page marker')).toBeInTheDocument();
    const body = fetchMock.calls.find((call) => call.url === '/api/memoir/sessions')?.body as FormData;
    expect(body.get('prompt')).toBe('What is a memory you want to keep?');
    expect(body.get('title')).toBe('The river');
    expect(body.get('transcript')).toBe('We swam in the river every summer.');
    expect(body.get('transcript_source')).toBe('typed');
  });

  it('records with mocked media, transcribes and saves the real recording', async () => {
    class FakeMediaRecorder {
      static instances: FakeMediaRecorder[] = [];
      state = 'inactive';
      mimeType = 'audio/webm';
      ondataavailable: ((event: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      constructor(public stream: MediaStream) {
        FakeMediaRecorder.instances.push(this);
      }
      start() {
        this.state = 'recording';
      }
      pause() {
        this.state = 'paused';
      }
      resume() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob(['voice-bytes'], { type: 'audio/webm' }) });
        this.onstop?.();
      }
    }
    const stopTrack = vi.fn();
    const getUserMedia = vi.fn(async () => ({
      getTracks: () => [{ stop: stopTrack }],
    }));
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia },
      configurable: true,
    });
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    fetchMock = installFetchMock([
      { method: 'POST', path: '/api/stt', body: { text: 'Spoken memory from the river.', language: 'en' } },
      { method: 'POST', path: '/api/memoir/sessions', body: { ...chapterOne, id: 'ch-recorded' } },
    ]);
    const { user } = renderWithProviders(
      <Routes>
        <Route path="/studios/memoir/record" element={<MemoirRecord />} />
        <Route path="/studios/memoir/:chapterId" element={<div>Recorded chapter marker</div>} />
      </Routes>,
      { route: '/studios/memoir/record' },
    );
    expect(getUserMedia).not.toHaveBeenCalled();
    await user.click(screen.getByRole('checkbox', { name: /I understand how my recording is saved/ }));
    await user.click(screen.getByRole('button', { name: 'Continue to record' }));
    expect(getUserMedia).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Start recording' }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledWith({ audio: true }));
    expect(screen.getByRole('meter', { name: 'Microphone level' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Pause recording' }));
    await user.click(screen.getByRole('button', { name: 'Resume recording' }));
    await user.click(screen.getByRole('button', { name: 'Stop & keep' }));
    expect(await screen.findByText('Review and save')).toBeInTheDocument();
    await waitFor(() =>
      expect((screen.getByLabelText('Transcript') as HTMLTextAreaElement).value).toBe(
        'Spoken memory from the river.',
      ),
    );
    expect(stopTrack).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Save chapter' }));
    expect(await screen.findByText('Recorded chapter marker')).toBeInTheDocument();
    const body = fetchMock.calls.find((call) => call.url === '/api/memoir/sessions')?.body as FormData;
    expect(body.get('audio')).toBeTruthy();
    expect(body.get('transcript')).toBe('Spoken memory from the river.');
    expect(body.get('transcript_source')).toBe('transcribed');
  });
});

describe('Memoir chapter player, shares and legacy wizard', () => {
  it('defaults to the real recording, hides synthetic playback and manages family shares', async () => {
    const share = {
      id: 'share-1',
      token: 'tok-1',
      url: '/share/tok-1',
      resource_type: 'memoir',
      resource_id: 'ch-1',
      label: 'First job',
      protected: false,
      expires_at: null,
      max_views: null,
      views: 0,
      revoked: false,
      created_at: '2026-01-15T10:00:00Z',
    };
    let shareBody: unknown = null;
    fetchMock = installFetchMock([
      { path: '/api/memoir/sessions/ch-1', body: chapterOne },
      { path: '/api/memoir/settings', body: settings },
      { path: '/api/shares?resource_type=memoir&resource_id=ch-1', body: [] },
      {
        method: 'POST',
        path: '/api/shares',
        body: (request: RecordedRequest) => {
          shareBody = request.body;
          return share;
        },
      },
      { method: 'DELETE', path: '/api/shares/share-1', status: 204, body: undefined },
    ]);
    const { user } = renderWithProviders(
      <Routes>
        <Route path="/studios/memoir/:chapterId" element={<MemoirChapter />} />
      </Routes>,
      { route: '/studios/memoir/ch-1' },
    );
    expect(await screen.findByRole('heading', { name: 'First job' })).toBeInTheDocument();
    expect(screen.getAllByText('Real recording (original voice)').length).toBeGreaterThan(0);
    const audio = screen.getByLabelText('Real recording of First job');
    expect(audio).toHaveAttribute('src', '/api/memoir/sessions/ch-1/audio');
    expect(screen.getByText('I worked at the bakery.')).toBeInTheDocument();
    expect(screen.getByAltText('The bakery on Main Street')).toHaveAttribute(
      'src',
      '/api/memoir/sessions/ch-1/photos/0',
    );
    expect(
      screen.getByText(/Generated-in-style playback is hidden/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Generated in style · synthetic/)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Password (optional)'), 'family');
    await user.click(screen.getByRole('button', { name: 'Create family link' }));
    expect(await screen.findByRole('link', { name: 'Open read-only page' })).toHaveAttribute(
      'href',
      '/share/tok-1',
    );
    expect(String(shareBody)).toContain('"resource_type":"memoir"');
    expect(String(shareBody)).toContain('"resource_id":"ch-1"');
    expect(String(shareBody)).toContain('"password":"family"');

    await user.click(screen.getByRole('button', { name: 'Revoke' }));
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Open read-only page' })).not.toBeInTheDocument(),
    );
  });

  it('enhances a chapter photo and cleans the real recording', async () => {
    const enhancedSession = {
      ...chapterOne,
      photos: [
        {
          ...chapterOne.photos[0],
          enhanced_filename: 'photo-1-enhanced.png',
          enhanced_url: '/api/memoir/sessions/ch-1/photos/0/enhanced',
          enhanced_label: 'Photo enhanced',
          enhanced_note: 'Restored locally with a gentle contrast boost.',
        },
      ],
    };
    const cleanedSession = {
      ...enhancedSession,
      cleaned_audio_ready: true,
      cleaned_audio_url: '/api/memoir/sessions/ch-1/audio/cleaned',
      cleaned_audio_label: 'Basic local filter',
      cleaned_audio_note: 'Reduced rumble with a basic local filter.',
    };
    fetchMock = installFetchMock([
      { method: 'GET', path: '/api/memoir/sessions/ch-1', body: chapterOne },
      { path: '/api/memoir/settings', body: settings },
      { path: '/api/shares?resource_type=memoir&resource_id=ch-1', body: [] },
      {
        method: 'POST',
        path: /^\/api\/memoir\/sessions\/ch-1\/photos\/0\/enhance$/,
        body: enhancedSession,
      },
      {
        method: 'POST',
        path: /^\/api\/memoir\/sessions\/ch-1\/clean$/,
        body: cleanedSession,
      },
    ]);
    const { user } = renderWithProviders(
      <Routes>
        <Route path="/studios/memoir/:chapterId" element={<MemoirChapter />} />
      </Routes>,
      { route: '/studios/memoir/ch-1' },
    );
    expect(await screen.findByRole('heading', { name: 'First job' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Enhance photo' }));
    const enhancedLink = await screen.findByRole('link', { name: 'Enhanced copy' });
    expect(enhancedLink).toHaveAttribute('href', '/api/memoir/sessions/ch-1/photos/0/enhanced');
    expect(screen.getByText('Photo enhanced')).toBeInTheDocument();
    expect(screen.getByText('Restored locally with a gentle contrast boost.')).toBeInTheDocument();
    expect(
      fetchMock.calls.some(
        (call) =>
          call.method === 'POST' &&
          call.url === '/api/memoir/sessions/ch-1/photos/0/enhance?mode=restore',
      ),
    ).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Clean recording' }));
    expect(await screen.findByText('Basic local filter')).toBeInTheDocument();
    expect(screen.getByLabelText('Cleaned recording of First job')).toHaveAttribute(
      'src',
      '/api/memoir/sessions/ch-1/audio/cleaned',
    );
    expect(screen.getByText('Reduced rumble with a basic local filter.')).toBeInTheDocument();
  });

  it('labels synthetic playback separately when legacy synthetic consent is on', async () => {
    fetchMock = installFetchMock([
      { path: '/api/memoir/sessions/ch-1', body: chapterOne },
      { path: '/api/memoir/settings', body: { ...settings, synthetic_answers_consent: true } },
      { path: '/api/shares?resource_type=memoir&resource_id=ch-1', body: [] },
    ]);
    renderWithProviders(
      <Routes>
        <Route path="/studios/memoir/:chapterId" element={<MemoirChapter />} />
      </Routes>,
      { route: '/studios/memoir/ch-1' },
    );
    expect(await screen.findByText('Generated in style · synthetic')).toBeInTheDocument();
    expect(screen.getByText(/Not the real recording/)).toBeInTheDocument();
  });

  it('walks the legacy wizard with defaults off, validation errors and confirmation', async () => {
    let estateBody: unknown = null;
    let settingsBody: unknown = null;
    let failNext = false;
    fetchMock = installFetchMock([
      { path: '/api/memoir/estate', body: estate },
      { path: '/api/memoir/settings', body: settings },
      {
        method: 'PUT',
        path: '/api/memoir/estate',
        body: (request: RecordedRequest) => {
          estateBody = request.body;
          if (failNext) {
            throw new Error('Executor name and contact are required for estate triggers');
          }
          return { ...estate, executor_name: 'Sam', executor_contact: 'sam@example.test' };
        },
      },
      {
        method: 'PUT',
        path: '/api/memoir/settings',
        body: (request: RecordedRequest) => {
          settingsBody = request.body;
          return { ...settings, synthetic_answers_consent: true };
        },
      },
    ]);
    const { user } = renderWithProviders(
      <Routes>
        <Route path="/studios/memoir/legacy" element={<MemoirLegacySettings />} />
      </Routes>,
      { route: '/studios/memoir/legacy' },
    );
    expect(await screen.findByRole('heading', { name: 'What each choice means' })).toBeInTheDocument();
    const posthumous = screen.getByRole('checkbox', { name: /Allow posthumous playback/ });
    expect(posthumous).not.toBeChecked();
    expect(screen.getByText(/Nothing plays after death/)).toBeInTheDocument();
    await user.click(posthumous);
    await user.click(screen.getByRole('checkbox', { name: /Allow generated-in-style answers/ }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.type(screen.getByLabelText('Executor name'), 'Sam');
    await user.type(screen.getByLabelText('Executor contact'), 'sam@example.test');
    await user.type(screen.getByLabelText('Next-of-kin name'), 'Lee');
    await user.type(screen.getByLabelText('Next-of-kin contact'), 'lee@example.test');
    await user.selectOptions(screen.getByRole('combobox', { name: /Trigger/ }), 'documented_instruction');
    await user.type(screen.getByLabelText('Written instruction'), 'Play with Sam.');
    await user.click(screen.getByRole('button', { name: 'Review' }));
    const save = screen.getByRole('button', { name: 'Save legacy settings' });
    expect(save).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /I have read the consequences/ }));
    failNext = true;
    await user.click(save);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Executor name and contact are required for estate triggers',
    );
    failNext = false;
    await user.click(save);
    expect(await screen.findByText(/Legacy settings saved/)).toBeInTheDocument();
    expect(String(estateBody)).toContain('"posthumous_playback_enabled":true');
    expect(String(estateBody)).toContain('"executor_name":"Sam"');
    expect(String(estateBody)).toContain('"trigger":"documented_instruction"');
    expect(String(settingsBody)).toContain('"synthetic_answers_consent":true');
  });
});

describe('Storybook Studio', () => {
  it('saves a consented parent voice, creates and edits stories, highlights words and exports', async () => {
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    let voiceForm = null as FormData | null;
    let editBody: unknown = null;
    let createBody: unknown = null;
    fetchMock = installFetchMock([
      {
        path: '/api/storybook/themes',
        body: { themes: [{ id: 'bedtime', title: 'Bedtime' }, { id: 'courage', title: 'Courage' }] },
      },
      { path: '/api/storybook/voices', body: { available: false, consent: false, voice_id: null } },
      { path: '/api/storybook/stories', body: { stories: [storyOne] } },
      {
        method: 'POST',
        path: '/api/storybook/voices',
        body: (request: RecordedRequest) => {
          voiceForm = request.body as FormData;
          return { available: true, consent: true, voice_id: 'parent-1' };
        },
      },
      {
        method: 'POST',
        path: '/api/storybook/stories',
        body: (request: RecordedRequest) => {
          createBody = request.body;
          return { ...storyOne, id: 'story-2', title: 'Mia and the Courage Story', theme: 'courage', theme_title: 'Courage' };
        },
      },
      {
        method: 'PUT',
        path: '/api/storybook/stories/story-1',
        body: (request: RecordedRequest) => {
          editBody = request.body;
          return { ...storyOne, title: 'Mia and the Moon', lines: ['Mia watched the moon.', 'Goodnight, Mia.'], narration: null };
        },
      },
      {
        method: 'POST',
        path: '/api/storybook/stories/story-1/narrate',
        body: narration,
      },
      { path: '/api/storybook/stories/story-1/export', body: 'pack-bytes' },
    ]);
    const { user } = renderWithProviders(<StorybookStudio />, { route: '/studios/storybook' });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bedtime stories in a parent voice' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Child faces and voices are never cloned/)).toBeInTheDocument();
    expect(screen.queryByText('Mia and the Bedtime Story')).not.toBeInTheDocument();

    const fileInput = screen.getByLabelText('Upload about one minute of clear speech');
    await user.upload(fileInput, new File(['wav-bytes'], 'parent.wav', { type: 'audio/wav' }));
    expect(await screen.findByText(/parent.wav/)).toBeInTheDocument();
    expect(screen.getByText(/tick consent, then save/)).toBeInTheDocument();
    const consentBox = screen.getByRole('checkbox', {
      name: /I consent to using my recorded voice locally/,
    });
    expect(consentBox).not.toBeChecked();
    await user.click(consentBox);
    await user.click(screen.getByRole('button', { name: 'Save voice' }));
    expect(await screen.findByText('Parent voice saved for local narration.')).toBeInTheDocument();
    expect(voiceForm?.get('consent')).toBe('true');
    expect(voiceForm?.get('narrator_is_parent')).toBe('true');
    expect(voiceForm?.get('attestation')).toContain('I consent to using my recorded voice locally');
    expect(await screen.findByText(/Illustrated avatar .* never a clone/)).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Mia and the Bedtime Story' }),
    ).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Theme'), 'courage');
    await user.type(screen.getByLabelText(/Child's name/), 'Mia');
    await user.type(screen.getByLabelText('Value to practise'), 'brave steps');
    await user.click(screen.getByRole('button', { name: 'Create story' }));
    await waitFor(() => expect(String(createBody)).toContain('"theme":"courage"'));
    expect(String(createBody)).toContain('"child_name":"Mia"');
    expect(String(createBody)).toContain('"lesson":"brave steps"');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Mia and the Courage Story' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mia and the Bedtime Story' }));
    const titleInput = screen.getByLabelText('Title');
    await user.clear(titleInput);
    await user.type(titleInput, 'Mia and the Moon');
    const lines = screen.getByLabelText('Story lines (one per line)');
    await user.clear(lines);
    await user.type(lines, 'Mia watched the moon.{enter}Goodnight, Mia.');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Story saved.')).toBeInTheDocument();
    expect(String(editBody)).toContain('"title":"Mia and the Moon"');

    await user.click(screen.getByRole('button', { name: 'Listen' }));
    expect(await screen.findByLabelText('Mia and the Moon narration')).toHaveAttribute(
      'src',
      '/api/storybook/narrations/narr-1/audio',
    );
    const audio = screen.getByLabelText('Mia and the Moon narration');
    Object.defineProperty(audio, 'currentTime', { value: 0.1, configurable: true });
    fireEvent.timeUpdate(audio);
    expect(screen.getByText('Once')).toHaveClass('is-active');

    await user.click(screen.getByRole('button', { name: 'Download story' }));
    await waitFor(() =>
      expect(
        fetchMock!.calls.some(
          (call) => call.url === '/api/storybook/stories/story-1/export?format=zip',
        ),
      ).toBe(true),
    );
    expect(clickSpy).toHaveBeenCalled();
  });
});
describe('Docent curator desk', () => {
  it('curates corpus entries, previews fallback answers, builds the entry kit and shows coverage', async () => {
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    let addBody: unknown = null;
    let editResetsApproval = false;
    fetchMock = installFetchMock([
      { path: '/api/docent/pack', body: pack },
      { path: '/api/docent/corpus', body: { items: [pendingItem, approvedItem] } },
      {
        path: '/api/docent/report',
        body: {
          pack_id: 'main',
          total_questions: 4,
          unanswered: 1,
          answered: 3,
          coverage_percent: 75,
          approved_items: 1,
          total_items: 2,
          top_questions: [{ question: 'when was the tower built', count: 3, answered: 3 }],
          top_unanswered: [{ question: 'who painted the ceiling', count: 1 }],
        },
      },
      { path: '/api/docent/entry', body: entry },
      {
        method: 'POST',
        path: '/api/docent/corpus',
        body: (request: RecordedRequest) => {
          addBody = request.body;
          return {
            ...pendingItem,
            id: 'item-3',
            question: 'Where are the toilets?',
            answer: 'By the west door.',
            source_title: 'Venue map',
            curator_name: 'Dr Curator',
          };
        },
      },
      {
        method: 'POST',
        path: '/api/docent/corpus/item-1/approve',
        body: { ...pendingItem, approved: true, approved_by: 'Dr Curator' },
      },
      {
        method: 'PUT',
        path: '/api/docent/corpus/item-2',
        body: (request: RecordedRequest) => {
          editResetsApproval = true;
          const patch = JSON.parse(String(request.body)) as { question: string; answer: string };
          return { ...approvedItem, ...patch, approved: false, approved_by: null };
        },
      },
      { method: 'DELETE', path: '/api/docent/corpus/item-1', status: 204, body: undefined },
      {
        method: 'POST',
        path: '/api/docent/ask',
        body: {
          pack_id: 'main',
          question: 'What is the ticket price?',
          answered: false,
          answer: 'I do not have a curator-approved answer for that yet. Please ask a member of staff.',
          citations: [],
          fictional_character_label: pack.fictional_label,
          ai_disclosure: pack.ai_disclosure,
          ai_label: 'AI-generated',
        },
      },
      { path: '/api/docent/transparency', body: { format: 'avatar-docent-transparency-v1', fictional_character: true } },
    ]);
    const { user } = renderWithProviders(<DocentStudio />, { route: '/studios/docent' });
    expect((await screen.findAllByText(pack.ai_disclosure)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(pack.fictional_label).length).toBeGreaterThan(0);
    expect(screen.getByText('1 pending')).toBeInTheDocument();
    expect(screen.getByText('1 live answers')).toBeInTheDocument();

    await user.type(
      within(screen.getByRole('region', { name: 'Add corpus entry' })).getByLabelText('Visitor question'),
      'Where are the toilets?',
    );
    await user.type(screen.getByLabelText('Approved answer'), 'By the west door.');
    await user.type(screen.getByLabelText('Source title'), 'Venue map');
    await user.click(screen.getByRole('button', { name: 'Add to to-curate queue' }));
    await waitFor(() => expect(String(addBody)).toContain('"approved":false'));
    expect(String(addBody)).toContain('"question":"Where are the toilets?"');
    expect(await screen.findByText('2 pending')).toBeInTheDocument();

    const pendingCard = screen.getByRole('region', { name: 'To curate' });
    const ceilingRow = within(pendingCard)
      .getAllByRole('listitem')
      .find((row) => row.textContent?.includes('Who painted the ceiling?'));
    expect(ceilingRow).toBeTruthy();
    await user.click(within(ceilingRow!).getByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(
        fetchMock!.calls.some((call) => call.url === '/api/docent/corpus/item-1/approve'),
      ).toBe(true),
    );
    expect(await screen.findByText('2 live answers')).toBeInTheDocument();

    const approvedCard = screen.getByRole('region', { name: 'Approved corpus' });
    const approvedRow = within(approvedCard)
      .getAllByRole('listitem')
      .find((row) => row.textContent?.includes('When was the tower built?'));
    expect(approvedRow).toBeTruthy();
    await user.click(within(approvedRow!).getByRole('button', { name: 'Edit' }));
    const editPanel = within(approvedRow!).getByLabelText('Answer');
    await user.clear(editPanel);
    await user.type(editPanel, 'The tower was built in 1891.');
    await user.click(within(approvedRow!).getByRole('button', { name: 'Save edit' }));
    await waitFor(() => expect(editResetsApproval).toBe(true));
    expect(await screen.findByText(/return to the to-curate queue/)).toBeInTheDocument();

    await user.type(
      within(screen.getByRole('region', { name: 'Preview visitor answer' })).getByLabelText('Visitor question'),
      'What is the ticket price?',
    );
    await user.click(screen.getByRole('button', { name: 'Ask the docent' }));
    expect(await screen.findByText(/Please ask a member of staff/)).toBeInTheDocument();
    expect(screen.getByText(/Fallback answer: a visitor is pointed to staff/)).toBeInTheDocument();

    expect(screen.getByText('75%')).toBeInTheDocument();
    expect(screen.getByText(/who painted the ceiling/)).toBeInTheDocument();

    const kit = screen.getByRole('region', { name: 'Entry kit' });
    await user.click(within(kit).getByRole('button', { name: 'Build entry kit' }));
    expect(await within(kit).findByDisplayValue('https://museum.example.test/docent/main')).toBeInTheDocument();
    expect(within(kit).getByRole('link', { name: 'Test on this device' })).toHaveAttribute(
      'href',
      'https://museum.example.test/docent/main',
    );
    await user.click(within(kit).getByRole('button', { name: 'Copy NFC payload' }));
    expect(await within(kit).findByRole('button', { name: 'Copied' })).toBeInTheDocument();
    await user.click(within(kit).getByRole('button', { name: 'Download QR poster (PNG)' }));
    await user.click(within(kit).getByRole('button', { name: 'Download table tent (PNG)' }));
    expect(clickSpy).toHaveBeenCalled();
    expect(within(kit).getByAltText('QR poster preview')).toHaveAttribute('src', 'data:image/png;base64,QR');

    await user.click(screen.getByRole('button', { name: 'Download transparency record' }));
    expect(await screen.findByText('Transparency record downloaded.')).toBeInTheDocument();
  });
});

describe('Care session runner', () => {
  it('runs a camera-free reminiscence session with usage stats by default and a handoff card', async () => {
    let sessionForm = null as FormData | null;
    let retentionToggles = 0;
    fetchMock = installFetchMock([
      { path: '/api/reminiscence/themes', body: { themes: [reminTheme] } },
      { path: '/api/reminiscence/settings', body: { transcript_retention: false, staff_name: '' } },
      {
        path: '/api/reminiscence/stats',
        body: {
          sessions_total: 0,
          themes: {},
          transcripts_retained: 0,
          photos_processed: 0,
          music_sessions: 0,
          camera_recordings: 0,
        },
      },
      { path: '/api/reminiscence/sessions', body: { sessions: [] } },
      {
        method: 'PUT',
        path: '/api/reminiscence/settings',
        body: (request: RecordedRequest) => {
          retentionToggles += 1;
          const patch = JSON.parse(String(request.body)) as { transcript_retention?: boolean; staff_name?: string };
          return {
            transcript_retention: patch.transcript_retention ?? false,
            staff_name: patch.staff_name ?? '',
          };
        },
      },
      {
        method: 'POST',
        path: '/api/reminiscence/sessions',
        body: (request: RecordedRequest) => {
          sessionForm = request.body as FormData;
          return reminHandoff;
        },
      },
    ]);
    const { user } = renderWithProviders(<CareRunner />, { route: '/studios/care' });
    expect(await screen.findByRole('radio', { name: /Childhood/ })).toBeInTheDocument();
    expect(screen.getByText('What games did you love as a child?')).toBeInTheDocument();
    expect(screen.getByText('Camera recording: always off')).toBeInTheDocument();
    const retention = screen.getByRole('checkbox', { name: /Keep transcripts and handoff notes/ });
    expect(retention).not.toBeChecked();
    await user.type(screen.getByLabelText('Staff member'), 'Nurse Lee');
    await user.type(screen.getByLabelText('Music title (optional)'), 'Blue Skies');
    await user.type(screen.getByLabelText(/Conversation notes/), 'She remembered hopscotch.');
    await user.type(screen.getByLabelText(/Handoff notes for the next carer/), 'Calm mood');
    await user.click(screen.getByRole('button', { name: 'Complete session & handoff' }));
    expect(await screen.findByText(/Reminiscence session on Childhood/)).toBeInTheDocument();
    expect(screen.getByText('Calm mood')).toBeInTheDocument();
    expect(screen.getByText('Off (always off in this runner)')).toBeInTheDocument();
    expect(screen.getByText('usage stats only; transcript not stored')).toBeInTheDocument();
    expect(sessionForm?.get('theme')).toBe('childhood');
    expect(sessionForm?.get('staff_name')).toBe('Nurse Lee');
    expect(sessionForm?.get('music_title')).toBe('Blue Skies');
    expect(sessionForm?.get('handoff_notes')).toBe('Calm mood');
    await waitFor(() => expect(retentionToggles).toBeGreaterThan(0));
  });
});

describe('Care session runner recording cleanup', () => {
  it('cleans a care recording locally with the basic denoise filter', async () => {
    let cleanForm = null as FormData | null;
    fetchMock = installFetchMock([
      { path: '/api/reminiscence/themes', body: { themes: [reminTheme] } },
      { path: '/api/reminiscence/settings', body: { transcript_retention: false, staff_name: '' } },
      {
        path: '/api/reminiscence/stats',
        body: {
          sessions_total: 0,
          themes: {},
          transcripts_retained: 0,
          photos_processed: 0,
          music_sessions: 0,
          camera_recordings: 0,
        },
      },
      { path: '/api/reminiscence/sessions', body: { sessions: [] } },
      {
        method: 'POST',
        path: '/api/clean/clips',
        status: 201,
        body: (request: RecordedRequest) => {
          cleanForm = request.body as FormData;
          return {
            id: 'cln-care',
            title: 'session',
            mode: 'denoise',
            mode_title: 'Reduce noise (basic)',
            original_bytes: 16000,
            bytes: 16000,
            duration_seconds: 1.5,
            sample_rate: 16000,
            channels: 1,
            generator: 'local-demo',
            model: 'local-demo',
            label: 'Local edit',
            note: 'Basic local filter: reduced background noise.',
            created_at: '2026-01-15T10:00:00Z',
            audio_url: '/api/clean/clips/cln-care',
            original_url: '/api/clean/clips/cln-care/original',
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<CareRunner />, { route: '/studios/care' });
    expect(await screen.findByRole('radio', { name: /Childhood/ })).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Clean recording' });
    expect(button).toBeDisabled();
    await user.upload(
      screen.getByLabelText('Recording to clean'),
      new File(['RIFFfake-wav'], 'session.wav', { type: 'audio/wav' }),
    );
    await user.click(button);
    expect(await screen.findByLabelText('Cleaned recording')).toHaveAttribute(
      'src',
      '/api/clean/clips/cln-care',
    );
    expect(screen.getByText('Local edit')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Download cleaned recording' })).toHaveAttribute(
      'href',
      '/api/clean/clips/cln-care?download=1',
    );
    expect(cleanForm?.get('mode')).toBe('denoise');
    expect((cleanForm?.get('audio') as File).name).toBe('session.wav');
  });
});

describe('Shared memoir chapter page', () => {
  it('shows the real recording label, audio, photos and transcript without an AI label', async () => {
    fetchMock = installFetchMock([
      {
        path: '/api/share/tok-memoir',
        body: {
          kind: 'memoir',
          title: 'First job',
          prompt: 'What was your first job?',
          transcript: 'I worked at the bakery.',
          story: '',
          created_at: '2026-01-15T10:00:00Z',
          duration_seconds: 12,
          has_audio: true,
          has_photos: true,
          photo_captions: ['The bakery on Main Street'],
          audio_url: '/api/share/tok-memoir/audio?password=family',
          photos: [
            {
              index: 0,
              caption: 'The bakery on Main Street',
              url: '/api/share/tok-memoir/photo/0?password=family',
            },
          ],
          mode: 'real_recording',
          label: 'Real recording (original voice)',
          synthetic: false,
          family_default: 'real_recording',
          note: "Shared read-only chapter. The recording is in the person's own voice.",
        },
      },
    ]);
    renderWithProviders(<SharePage token="tok-memoir" />, { route: '/share/tok-memoir' });
    expect(await screen.findByRole('heading', { name: 'First job' })).toBeInTheDocument();
    expect(screen.getAllByText('Real recording (original voice)').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Real recording of First job')).toHaveAttribute(
      'src',
      '/api/share/tok-memoir/audio?password=family',
    );
    expect(screen.getByText('I worked at the bakery.')).toBeInTheDocument();
    expect(screen.getByAltText('The bakery on Main Street')).toHaveAttribute(
      'src',
      '/api/share/tok-memoir/photo/0?password=family',
    );
    expect(screen.queryByText('AI-generated content')).not.toBeInTheDocument();
    expect(screen.getByText(/shared read-only from an Avatar studio/)).toBeInTheDocument();
  });
});
