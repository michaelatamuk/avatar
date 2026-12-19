import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { SingStudio } from './SingStudio';

const NOW = '2026-01-15T10:00:00Z';

const catalog = {
  styles: [
    { id: 'pop', title: 'Pop', description: 'Bright, upbeat pop melody.' },
    { id: 'ballad', title: 'Ballad', description: 'Slow, emotional piano ballad.' },
  ],
  voices: [
    { id: 'any', title: 'Any voice' },
    { id: 'female', title: 'Female vocals' },
  ],
  label: 'AI-generated',
  local_only: true,
  worker: {
    worker_configured: false,
    worker_local: false,
    worker_sing_available: false,
    worker_model: '',
    worker_error: null,
  },
  note: 'Sing runs only on this machine: a local music worker when available, otherwise the built-in local synth melody.',
};

const lyrics = 'Rooftop lights are calling\nCity hums a tune';

const createdSong = {
  id: 'sing-1',
  title: 'Rooftop lights',
  style: 'ballad',
  style_title: 'Ballad',
  voice: 'female',
  voice_title: 'Female vocals',
  lyrics,
  seconds: 21.3,
  sample_rate: 16000,
  generator: 'local-demo',
  model: 'local-demo',
  label: 'AI-generated',
  note: 'Local demo melody with a synth lead; enable the local music worker (ACE-Step) for real sung vocals.',
  persona_id: '',
  created_at: NOW,
  audio_url: '/api/sing/songs/sing-1',
};

let fetchMock: FetchMock | null = null;

beforeEach(() => {
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:sing-clip'),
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

describe('Sing', () => {
  it('writes and sings a song locally with the AI label', async () => {
    let submitted: Record<string, unknown> | null = null;
    fetchMock = installFetchMock([
      { path: '/api/sing/presets', body: catalog },
      { path: '/api/sing/songs', body: { songs: [] } },
      {
        method: 'POST',
        path: '/api/sing/songs',
        status: 201,
        body: (request: RecordedRequest) => {
          submitted = JSON.parse(String(request.body)) as Record<string, unknown>;
          return createdSong;
        },
      },
    ]);
    const { user } = renderWithProviders(<SingStudio />, { route: '/sing' });
    expect(
      await screen.findByRole('heading', { name: 'Give your persona a song.' }),
    ).toBeInTheDocument();
    expect(await screen.findByText(/runs only on this machine/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Song title (optional)'), 'Rooftop lights');
    await user.selectOptions(screen.getByLabelText('Style'), 'ballad');
    expect(screen.getByText('Slow, emotional piano ballad.')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Vocals'), 'female');
    await user.click(screen.getByRole('button', { name: 'Try sample lyrics' }));
    const lyricsField = screen.getByLabelText('Lyrics');
    expect((lyricsField as HTMLTextAreaElement).value).toContain('Rooftop lights are calling');
    await user.clear(lyricsField);
    await user.type(lyricsField, 'Rooftop lights are calling{Enter}City hums a tune');

    await user.click(screen.getByRole('button', { name: 'Sing song' }));

    const audio = await screen.findByLabelText('AI-generated song: Rooftop lights');
    expect(audio.tagName).toBe('AUDIO');
    expect(audio).toHaveAttribute('src', '/api/sing/songs/sing-1');
    const result = within(screen.getByRole('region', { name: 'Sing result' }));
    expect(result.getByText('AI-generated')).toBeInTheDocument();
    expect(result.getByText('Ballad')).toBeInTheDocument();
    expect(result.getByText('Female vocals')).toBeInTheDocument();
    expect(result.getByText('Local demo melody')).toBeInTheDocument();
    expect(result.getByText(/Rooftop lights are calling/)).toBeInTheDocument();
    expect(
      result.getByText(
        'Local demo melody with a synth lead; enable the local music worker (ACE-Step) for real sung vocals.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open song: Rooftop lights' })).toBeInTheDocument();

    expect(submitted).not.toBeNull();
    expect(submitted!.title).toBe('Rooftop lights');
    expect(submitted!.style).toBe('ballad');
    expect(submitted!.voice).toBe('female');
    expect(submitted!.lyrics).toBe(lyrics);

    await waitFor(() => expect(screen.getByLabelText('Song title (optional)')).toHaveValue(''));
    expect(screen.getByLabelText('Lyrics')).toHaveValue('');
  });

  it('switches between saved songs and deletes one', async () => {
    const second = {
      ...createdSong,
      id: 'sing-2',
      title: 'Sleepy moon',
      style: 'lullaby',
      style_title: 'Lullaby',
      lyrics: 'Sleepy moon above the hill',
      audio_url: '/api/sing/songs/sing-2',
    };
    fetchMock = installFetchMock([
      { path: '/api/sing/presets', body: catalog },
      { path: '/api/sing/songs', body: { songs: [createdSong, second] } },
      { method: 'DELETE', path: '/api/sing/songs/sing-1', status: 204 },
    ]);
    const { user } = renderWithProviders(<SingStudio />, { route: '/sing' });

    expect(
      await screen.findByLabelText('AI-generated song: Rooftop lights'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open song: Sleepy moon' }));
    expect(
      await screen.findByLabelText('AI-generated song: Sleepy moon'),
    ).toHaveAttribute('src', '/api/sing/songs/sing-2');
    expect(screen.getByText('Lullaby')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open song: Rooftop lights' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    expect(
      await screen.findByLabelText('AI-generated song: Sleepy moon'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Open song: Rooftop lights' }),
    ).not.toBeInTheDocument();
    expect(fetchMock.calls.some((call) => call.method === 'DELETE')).toBe(true);
  });
});
