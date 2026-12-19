import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';

const voiceMocks = vi.hoisted(() => ({
  synthesize: vi.fn(async () => new Blob(['RIFF'], { type: 'audio/wav' })),
}));

const personaMocks = vi.hoisted(() => ({
  state: null as null | { personas: unknown[]; activePersonaId: string | null },
}));

vi.mock('../../state/VoiceProvider', () => ({
  useVoice: () => ({
    voices: [{ id: 'default', name: 'Default voice', languages: ['en'], clone: false }],
    defaultVoiceId: 'default',
    synthesize: voiceMocks.synthesize,
  }),
}));

vi.mock('../../state/PersonasProvider', () => ({
  usePersonasOptional: () => personaMocks.state,
}));

import { LookStudio } from './LookStudio';

const NOW = '2026-01-15T10:00:00Z';

const info = {
  local_only: true,
  label: 'AI-generated answer',
  worker: {
    worker_configured: false,
    worker_local: false,
    worker_vision_available: false,
    worker_model: '',
    worker_error: null,
  },
  local_endpoint: false,
  local_model: '',
  note: 'Look runs only on this machine: the local vision worker or a local vision endpoint when configured, otherwise the built-in local inspector. No cloud vision service is called.',
};

const createdSession = {
  id: 'look-1',
  question: 'Describe this photo',
  answer:
    'This is a square image (80×80) with vivid red and pink tones; the overall lighting looks evenly lit. In local demo mode I can only inspect size, colors and lighting — connect a local vision model for real understanding of people, objects and text.',
  source: 'local-demo',
  model: 'local-demo',
  label: 'AI-generated answer',
  note: 'Local demo inspector: it reads size, colors and lighting; connect a local vision model for real image understanding.',
  persona_id: '',
  width: 80,
  height: 80,
  created_at: NOW,
  image_url: '/api/look/sessions/look-1/image',
};

let fetchMock: FetchMock | null = null;

beforeEach(() => {
  voiceMocks.synthesize.mockClear();
  personaMocks.state = null;
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:look-answer-audio'),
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

describe('Look', () => {
  it('answers a question about an uploaded photo locally and reads it aloud', async () => {
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/look/info', body: info },
      { path: '/api/look/sessions', body: { sessions: [] } },
      {
        method: 'POST',
        path: '/api/look/sessions',
        status: 201,
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return createdSession;
        },
      },
    ]);
    const { user } = renderWithProviders(<LookStudio />, { route: '/look' });
    expect(
      await screen.findByRole('heading', { name: 'Let your persona see a picture.' }),
    ).toBeInTheDocument();
    expect(await screen.findByText(/runs only on this machine/i)).toBeInTheDocument();

    const file = new File(['fake-png'], 'photo.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Or upload a photo to look at'), file);
    expect(screen.getByText('photo.png')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Describe this photo' }));
    expect(screen.getByLabelText('What do you want to know about the picture?')).toHaveValue(
      'Describe this photo',
    );
    await user.click(screen.getByRole('button', { name: 'Ask about picture' }));

    expect(
      await screen.findByRole('img', { name: 'Picture being described: Describe this photo' }),
    ).toHaveAttribute('src', '/api/look/sessions/look-1/image');
    const result = within(screen.getByRole('region', { name: 'Look result' }));
    expect(result.getByText('AI-generated answer')).toBeInTheDocument();
    expect(result.getByText(/This is a square image/)).toBeInTheDocument();
    expect(result.getByText('Local demo inspector')).toBeInTheDocument();
    expect(result.getByText(/Local demo inspector: it reads size/)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Open answer: Describe this photo' }),
    ).toBeInTheDocument();

    expect(submitted).not.toBeNull();
    expect(submitted!.get('question')).toBe('Describe this photo');
    expect((submitted!.get('image') as File).name).toBe('photo.png');

    await user.click(screen.getByRole('button', { name: 'Listen to answer' }));
    expect(await screen.findByLabelText('Spoken answer')).toHaveAttribute(
      'src',
      'blob:look-answer-audio',
    );
    expect(voiceMocks.synthesize).toHaveBeenCalledWith(
      createdSession.answer,
      'en',
      undefined,
      'default',
    );
  });

  it('switches between saved answers and deletes one', async () => {
    const second = {
      ...createdSession,
      id: 'look-2',
      question: 'What colors stand out?',
      answer: 'The main colors are blue and white.',
      image_url: '/api/look/sessions/look-2/image',
    };
    fetchMock = installFetchMock([
      { path: '/api/look/info', body: info },
      { path: '/api/look/sessions', body: { sessions: [createdSession, second] } },
      { method: 'DELETE', path: '/api/look/sessions/look-1', status: 204 },
    ]);
    const { user } = renderWithProviders(<LookStudio />, { route: '/look' });

    expect(
      await screen.findByRole('img', { name: 'Picture being described: Describe this photo' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open answer: What colors stand out?' }));
    expect(
      await screen.findByRole('img', { name: 'Picture being described: What colors stand out?' }),
    ).toBeInTheDocument();
    expect(screen.getByText('The main colors are blue and white.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open answer: Describe this photo' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    expect(
      await screen.findByRole('img', { name: 'Picture being described: What colors stand out?' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Open answer: Describe this photo' }),
    ).not.toBeInTheDocument();
    expect(fetchMock.calls.some((call) => call.method === 'DELETE')).toBe(true);
  });
});


describe('Look with a persona', () => {
  it('lets the chosen persona look at a picture, speak the answer and keep the same video reply persona', async () => {
    personaMocks.state = {
      activePersonaId: 'p1',
      personas: [
        {
          id: 'p1',
          name: 'Nova',
          tagline: 'Friendly companion',
          mode: 'companion',
          language: 'auto',
          system_prompt: '',
          voice_id: 'vivian',
          photo_url: '/api/personas/p1/photo',
          is_preset: false,
        },
      ],
    };
    const personaSession = {
      ...createdSession,
      id: 'look-3',
      answer: "I'm Nova. Ooh, let me take a look. This is a square image.",
      persona_id: 'p1',
      persona_name: 'Nova',
      image_url: '/api/look/sessions/look-3/image',
    };
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/look/info', body: info },
      { path: '/api/look/sessions', body: { sessions: [] } },
      {
        method: 'POST',
        path: '/api/look/sessions',
        status: 201,
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return personaSession;
        },
      },
    ]);
    const { user } = renderWithProviders(<LookStudio />, { route: '/look' });

    const who = await screen.findByLabelText('Who is looking?');
    await waitFor(() => expect(who).toHaveValue('p1'));
    expect(within(who).getByRole('option', { name: /Nova/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Picture to look at')).toHaveValue('p1');

    await user.click(screen.getByRole('button', { name: 'Describe this photo' }));
    await user.click(screen.getByRole('button', { name: 'Ask about picture' }));

    expect(
      await screen.findByRole('heading', { name: 'Answer from Nova' }),
    ).toBeInTheDocument();
    const result = within(screen.getByRole('region', { name: 'Look result' }));
    expect(result.getByText(/I'm Nova\./)).toBeInTheDocument();
    expect(result.getByText(/Video reply uses Nova's photo and voice/)).toBeInTheDocument();
    expect(result.getByRole('button', { name: 'Make a video reply with Nova' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open answer: Describe this photo' })).toBeInTheDocument();

    expect(submitted).not.toBeNull();
    expect(submitted!.get('persona_id')).toBe('p1');
    expect(submitted!.get('picture_persona_id')).toBe('p1');
    expect(submitted!.get('image')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Listen to answer' }));
    expect(voiceMocks.synthesize).toHaveBeenCalledWith(
      personaSession.answer,
      'en',
      'p1',
      'vivian',
    );
  });
});


describe('Look video mode', () => {
  it('asks about an uploaded video through the Video tab', async () => {
    const videoSession = {
      ...createdSession,
      id: 'look-video-1',
      kind: 'video',
      question: 'Describe this video',
      answer: "I'm Nova. I sampled 2 frame(s) from the video; motion between them looks gentle.",
      image_url: '',
      video_url: '/api/look/sessions/look-video-1/video',
      width: 320,
      height: 240,
    };
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/look/info', body: info },
      { path: '/api/look/sessions', body: { sessions: [] } },
      {
        method: 'POST',
        path: '/api/look/videos',
        status: 201,
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return videoSession;
        },
      },
    ]);
    const { user } = renderWithProviders(<LookStudio />, { route: '/look' });
    await screen.findByRole('heading', { name: 'Let your persona see a picture.' });
    await user.click(screen.getByRole('tab', { name: 'Video' }));
    const file = new File(['fake-video'], 'clip.mp4', { type: 'video/mp4' });
    await user.upload(screen.getByLabelText('Upload a video to look at'), file);
    expect(screen.getByText('clip.mp4')).toBeInTheDocument();
    await user.type(
      screen.getByLabelText('What do you want to know about the picture?'),
      'Describe this video',
    );
    await user.click(screen.getByRole('button', { name: 'Ask about video' }));

    const video = await screen.findByLabelText('Video being described: Describe this video');
    expect(video.tagName).toBe('VIDEO');
    expect(video).toHaveAttribute('src', '/api/look/sessions/look-video-1/video');
    const result = within(screen.getByRole('region', { name: 'Look result' }));
    expect(result.getByText('Video')).toBeInTheDocument();
    expect(result.getByText('320×240')).toBeInTheDocument();
    expect(result.getByText(/I sampled 2 frame/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open answer: Describe this video' })).toBeInTheDocument();
    expect(submitted).not.toBeNull();
    expect(submitted!.get('question')).toBe('Describe this video');
    expect((submitted!.get('video') as File).name).toBe('clip.mp4');
  });
});
