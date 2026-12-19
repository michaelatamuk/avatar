import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';

const voiceMocks = vi.hoisted(() => ({
  synthesize: vi.fn(async () => new Blob(['RIFF'], { type: 'audio/wav' })),
}));

vi.mock('../../state/VoiceProvider', () => ({
  useVoice: () => ({
    voices: [{ id: 'default', name: 'Default voice', languages: ['en'], clone: false }],
    defaultVoiceId: 'default',
    synthesize: voiceMocks.synthesize,
  }),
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
