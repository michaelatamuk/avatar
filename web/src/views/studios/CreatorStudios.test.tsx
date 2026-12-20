import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';

vi.mock('../../state/VoiceProvider', () => ({
  useVoice: () => ({
    voices: [{ id: 'default', name: 'Default voice', languages: ['en'], clone: false }],
    defaultVoiceId: 'default',
    synthesize: vi.fn(async () => new Blob(['RIFF'], { type: 'audio/wav' })),
  }),
}));

import { DubStudio } from './DubStudio';
import { LessonStudio } from './LessonStudio';
import { OtherToolsView } from './OtherToolsView';
import { PodcastStudio } from './PodcastStudio';

describe('Other tools', () => {
  it('lists every non-Avatar tool with its own destination', () => {
    renderWithProviders(<OtherToolsView />, { route: '/tools' });
    expect(screen.getByRole('heading', { name: 'Other tools' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Curator Docent' })).toHaveAttribute('href', '/studios/docent');
    expect(screen.getByRole('link', { name: 'Open session runner' })).toHaveAttribute('href', '/studios/care');
    expect(screen.getByRole('link', { name: 'Open Ask' })).toHaveAttribute('href', '/ask');
    expect(screen.getByRole('link', { name: 'Open Enhance' })).toHaveAttribute('href', '/enhance');
    expect(screen.getByRole('link', { name: 'Open Cutout' })).toHaveAttribute('href', '/cutout');
    expect(screen.getByRole('link', { name: 'Open Clean' })).toHaveAttribute('href', '/clean');
    expect(screen.getByRole('link', { name: 'Open Sculpt' })).toHaveAttribute('href', '/sculpt');
    expect(screen.getByRole('link', { name: 'Open Library' })).toHaveAttribute('href', '/library');
    expect(screen.getByRole('link', { name: 'Open Settings' })).toHaveAttribute('href', '/settings');
    expect(screen.getByRole('link', { name: /Labs & API/ })).toHaveAttribute('href', '/labs');
  });
});

let fetchMock: FetchMock | null = null;

beforeEach(() => {
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:creator-studio-test'),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    value: vi.fn(),
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
  vi.restoreAllMocks();
});

const NOW = '2026-01-15T10:00:00Z';

const dubJob = {
  id: 'dub-1',
  title: 'Launch clip',
  source_language: 'en',
  source_language_title: 'English',
  target_language: 'es',
  target_language_title: 'Spanish',
  original_script: 'Hello everyone.',
  dub_script: '[Demo translation to Spanish]\nHello everyone.',
  translation_mode: 'demo',
  note: 'Demo translation: connect a language model for real translation, or edit the dub script below.',
  voice_id: 'default',
  status: 'ready',
  created_at: NOW,
  updated_at: NOW,
};

describe('Dub Studio', () => {
  it('creates a dub, edits the target script and saves it', async () => {
    let updateBody: RecordedRequest['body'] = null;
    fetchMock = installFetchMock([
      {
        path: '/api/dub/languages',
        body: {
          languages: [
            { id: 'en', title: 'English' },
            { id: 'es', title: 'Spanish' },
          ],
        },
      },
      { path: '/api/dub/jobs', body: { jobs: [] } },
      { method: 'POST', path: '/api/dub/jobs', status: 201, body: dubJob },
      {
        method: 'PUT',
        path: '/api/dub/jobs/dub-1',
        body: (request: RecordedRequest) => {
          updateBody = request.body;
          return { ...dubJob, dub_script: 'Hola a todos.', voice_id: 'default' };
        },
      },
    ]);
    const { user } = renderWithProviders(<DubStudio />, { route: '/studios/dub' });
    expect(await screen.findByRole('heading', { name: 'Dub your video into another language' })).toBeInTheDocument();

    await user.type(screen.getByLabelText('What is said in the video'), 'Hello everyone.');
    await user.click(screen.getByRole('button', { name: 'Create dub' }));
    expect(await screen.findByText('Demo translation: connect a language model for real translation, or edit the dub script below.')).toBeInTheDocument();

    const dubScript = screen.getByLabelText('Dub script (Spanish)');
    await user.clear(dubScript);
    await user.type(dubScript, 'Hola a todos.');
    await user.click(screen.getByRole('button', { name: 'Save dub' }));
    expect(await screen.findByText('Dub saved.')).toBeInTheDocument();
    expect(String(updateBody)).toContain('Hola a todos.');
    expect(screen.getByRole('link', { name: 'Download script PDF' })).toHaveAttribute(
      'href',
      '/api/dub/jobs/dub-1/export?format=pdf',
    );
    expect(screen.getByRole('link', { name: 'Download script JSON' })).toHaveAttribute(
      'href',
      '/api/dub/jobs/dub-1/export?format=json',
    );
  });
});

const lesson = {
  id: 'lesson-1',
  topic: 'Photosynthesis',
  title: 'Photosynthesis: a quick lesson',
  level: 'beginner',
  notes: 'Plants turn sunlight into energy.',
  source: 'demo',
  summary: 'A short lesson on Photosynthesis.',
  sections: [
    { heading: 'What it is', body: 'Photosynthesis is how plants use sunlight.' },
    { heading: 'Why it matters', body: 'It feeds almost every food chain.' },
  ],
  key_points: ['Plants use sunlight.', 'Leaves absorb light.', 'Oxygen is released.'],
  quiz: [
    {
      question: 'What is this lesson about?',
      options: ['Photosynthesis', 'Shopping', 'Weather', 'Sports'],
      answer_index: 0,
      explanation: 'This lesson introduces Photosynthesis.',
    },
  ],
  practice_task: 'Explain Photosynthesis in three sentences.',
  narration_script: 'Photosynthesis: a quick lesson.',
  created_at: NOW,
  updated_at: NOW,
};

describe('Lesson Studio', () => {
  it('builds a lesson and checks quiz answers', async () => {
    let createBody: RecordedRequest['body'] = null;
    fetchMock = installFetchMock([
      { path: '/api/lessons', body: { lessons: [] } },
      {
        method: 'POST',
        path: '/api/lessons',
        status: 201,
        body: (request: RecordedRequest) => {
          createBody = request.body;
          return lesson;
        },
      },
    ]);
    const { user } = renderWithProviders(<LessonStudio />, { route: '/studios/lesson' });
    expect(await screen.findByRole('heading', { name: 'Turn a topic or your notes into a short lesson' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Topic'), 'Photosynthesis');
    await user.type(screen.getByLabelText('Your notes (optional)'), 'Plants turn sunlight into energy.');
    await user.click(screen.getByRole('button', { name: 'Create lesson' }));
    expect(await screen.findByRole('heading', { name: 'Photosynthesis: a quick lesson' })).toBeInTheDocument();
    expect(String(createBody)).toContain('Photosynthesis');
    expect(screen.getByRole('link', { name: 'Download handout PDF' })).toHaveAttribute(
      'href',
      '/api/lessons/lesson-1/export?format=pdf',
    );
    expect(screen.getByRole('link', { name: 'Download lesson JSON' })).toHaveAttribute(
      'href',
      '/api/lessons/lesson-1/export?format=json',
    );
    expect(screen.getByText('Plants use sunlight.')).toBeInTheDocument();

    await user.click(screen.getByLabelText('Photosynthesis'));
    expect(await screen.findByText(/Correct\./)).toBeInTheDocument();
  });
});

const openingEpisode = {
  id: 'episode-1',
  title: 'Local AI studios',
  topic: 'Local AI studios',
  host_name: 'Nova',
  guest_name: 'Alex',
  persona_id: 'persona-nova',
  status: 'in_progress',
  turns: [
    {
      id: 'turn-1',
      role: 'host',
      text: "Welcome! Today we're talking about Local AI studios. What got you interested in it?",
      created_at: NOW,
    },
  ],
  summary: '',
  show_notes: [],
  clips: [],
  created_at: NOW,
  updated_at: NOW,
};

describe('Podcast / Interview Studio', () => {
  it('starts an episode, adds turns and finishes with notes and clips', async () => {
    fetchMock = installFetchMock([
      { path: '/api/podcast/episodes', body: { episodes: [] } },
      { method: 'POST', path: '/api/podcast/episodes', status: 201, body: openingEpisode },
      {
        method: 'POST',
        path: '/api/podcast/episodes/episode-1/turns',
        body: {
          ...openingEpisode,
          turns: [
            ...openingEpisode.turns,
            { id: 'turn-2', role: 'guest', text: 'I wanted to run models on my own laptop.', created_at: NOW },
            { id: 'turn-3', role: 'host', text: 'What surprised you most about that?', created_at: NOW },
          ],
        },
      },
      {
        method: 'POST',
        path: '/api/podcast/episodes/episode-1/finish',
        body: {
          ...openingEpisode,
          status: 'ready',
          summary: 'Nova and Alex talk about local AI studios.',
          show_notes: ['I wanted to run models on my own laptop.'],
          clips: [{ quote: 'I wanted to run models on my own laptop.', why: 'Strong answer' }],
        },
      },
    ]);
    const { user } = renderWithProviders(<PodcastStudio />, { route: '/studios/podcast' });
    expect(await screen.findByRole('heading', { name: 'Record an interview with a persona host' })).toBeInTheDocument();
    expect(screen.getByText('Revoice a guest clip')).toBeInTheDocument();
    expect(screen.getByText('Revoice a speech clip')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Episode topic'), 'Local AI studios');
    await user.click(screen.getByRole('button', { name: 'Start episode' }));
    expect(await screen.findByText(/What got you interested in it\?/)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Your answer'), 'I wanted to run models on my own laptop.');
    await user.click(screen.getByRole('button', { name: 'Send answer' }));
    expect(await screen.findByText('What surprised you most about that?')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Finish episode' }));
    await waitFor(() => expect(screen.getByText('Summary')).toBeInTheDocument());
    expect(screen.getByText('Nova and Alex talk about local AI studios.')).toBeInTheDocument();
    expect(screen.getByText('Clip ideas')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download transcript (.md)' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Download notebook PDF' })).toHaveAttribute(
      'href',
      '/api/podcast/episodes/episode-1/export?format=pdf',
    );
    expect(screen.getByRole('link', { name: 'Download notebook JSON' })).toHaveAttribute(
      'href',
      '/api/podcast/episodes/episode-1/export?format=json',
    );
  });

  it('labels speakers and chapters for the selected episode', async () => {
    let scribeCalls = 0;
    const scribedEpisode = {
      ...openingEpisode,
      turns: [
        ...openingEpisode.turns,
        { id: 'turn-2', role: 'guest', text: 'I wanted to run models on my own laptop.', created_at: NOW },
      ],
      scribe: {
        turns: [
          { order: 1, speaker: 'Nova', text: 'Welcome!' },
          { order: 2, speaker: 'Alex', text: 'I wanted to run models on my own laptop.' },
        ],
        speakers: ['Nova', 'Alex'],
        chapters: [
          {
            order: 1,
            title: 'Welcome to the show',
            start_turn: 1,
            end_turn: 2,
            summary: 'Nova asks Alex what got them started.',
          },
        ],
        label: 'Local speaker labels',
        note: 'Scribe ran locally with a rule-based speaker/chapter pass.',
      },
    };
    fetchMock = installFetchMock([
      { path: '/api/podcast/episodes', body: { episodes: [openingEpisode] } },
      {
        method: 'POST',
        path: '/api/podcast/episodes/episode-1/scribe',
        body: () => {
          scribeCalls += 1;
          return scribedEpisode;
        },
      },
    ]);
    const { user } = renderWithProviders(<PodcastStudio />, { route: '/studios/podcast' });
    await screen.findByRole('heading', { name: 'Record an interview with a persona host' });
    await user.click(await screen.findByRole('button', { name: 'Label speakers & chapters' }));
    expect(await screen.findByText('Local speaker labels')).toBeInTheDocument();
    expect(scribeCalls).toBe(1);
    expect(screen.getByText('Welcome to the show')).toBeInTheDocument();
    expect(screen.getByText('Turns 1–2')).toBeInTheDocument();
    expect(screen.getByText('Nova asks Alex what got them started.')).toBeInTheDocument();
    expect(screen.getByText('Scribe ran locally with a rule-based speaker/chapter pass.')).toBeInTheDocument();
    expect(screen.getAllByText('Nova').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Alex').length).toBeGreaterThan(0);
  });
});


const cleanedClip = {
  id: 'cln-1',
  title: 'episode',
  mode: 'denoise',
  mode_title: 'Reduce noise (basic)',
  original_bytes: 32044,
  bytes: 32044,
  duration_seconds: 2.5,
  sample_rate: 16000,
  channels: 1,
  generator: 'local-demo',
  model: 'local-demo',
  label: 'Local edit',
  note: 'Basic local filter: reduced background noise.',
  created_at: NOW,
  audio_url: '/api/clean/clips/cln-1',
  original_url: '/api/clean/clips/cln-1/original',
};

describe('Podcast Studio recording cleanup', () => {
  it('cleans an uploaded recording with the fixed denoise mode', async () => {
    let cleanForm = null as FormData | null;
    fetchMock = installFetchMock([
      { path: '/api/podcast/episodes', body: { episodes: [] } },
      {
        method: 'POST',
        path: '/api/clean/clips',
        status: 201,
        body: (request: RecordedRequest) => {
          cleanForm = request.body as FormData;
          return cleanedClip;
        },
      },
    ]);
    const { user } = renderWithProviders(<PodcastStudio />, { route: '/studios/podcast' });
    await screen.findByRole('heading', { name: 'Record an interview with a persona host' });
    const button = screen.getByRole('button', { name: 'Clean recording' });
    expect(button).toBeDisabled();
    await user.upload(
      screen.getByLabelText('Recording to clean'),
      new File(['RIFFfake-wav'], 'episode.wav', { type: 'audio/wav' }),
    );
    expect(button).toBeEnabled();
    await user.click(button);
    expect(await screen.findByLabelText('Cleaned recording')).toHaveAttribute(
      'src',
      '/api/clean/clips/cln-1',
    );
    expect(screen.getByText('Local edit')).toBeInTheDocument();
    expect(screen.getByText('Basic local filter: reduced background noise.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Download cleaned recording' })).toHaveAttribute(
      'href',
      '/api/clean/clips/cln-1?download=1',
    );
    expect(cleanForm?.get('mode')).toBe('denoise');
    expect((cleanForm?.get('audio') as File).name).toBe('episode.wav');
  });
});

describe('Dub Studio transcription upload', () => {
  it('fills the script from an uploaded clip using the local transcript endpoint', async () => {
    let uploadedName = '';
    fetchMock = installFetchMock([
      {
        path: '/api/dub/languages',
        body: { languages: [{ id: 'en', title: 'English' }, { id: 'es', title: 'Spanish' }] },
      },
      { path: '/api/dub/jobs', body: { jobs: [] } },
      {
        method: 'POST',
        path: '/api/dub/transcribe',
        body: (request: RecordedRequest) => {
          const form = request.body as FormData;
          uploadedName = (form.get('file') as File).name;
          return { script: 'Hello from the uploaded clip', language: 'en', duration_seconds: 2.5 };
        },
      },
    ]);
    const { user } = renderWithProviders(<DubStudio />, { route: '/studios/dub' });
    await screen.findByRole('heading', { name: 'Dub your video into another language' });
    const file = new File(['fake-video'], 'interview.mp4', { type: 'video/mp4' });
    await user.upload(screen.getByLabelText('Upload video or audio to transcribe (optional)'), file);
    await waitFor(() =>
      expect(screen.getByLabelText('What is said in the video')).toHaveValue(
        'Hello from the uploaded clip',
      ),
    );
    expect(uploadedName).toBe('interview.mp4');
  });
});
