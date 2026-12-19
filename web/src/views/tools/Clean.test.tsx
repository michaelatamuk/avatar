import { afterEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { CleanTool } from './CleanTool';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const info = {
  modes: [
    { id: 'denoise', title: 'Reduce noise', description: 'Gently filter hiss and room noise.' },
    {
      id: 'vocals',
      title: 'Keep vocals (basic)',
      description: 'Mid-channel extraction from stereo.',
    },
    {
      id: 'instrumental',
      title: 'Remove center vocal (basic)',
      description: 'Center-channel cancellation for karaoke.',
    },
  ],
  label: 'Local edit',
  local_only: true,
  worker: {
    worker_configured: false,
    worker_local: false,
    worker_clean_available: false,
    worker_model: '',
    worker_error: null,
  },
  note: 'Clean runs only on this machine with built-in basic filters.',
};

const clip = {
  id: 'cln-1',
  title: 'voice',
  mode: 'instrumental',
  mode_title: 'Remove center vocal (basic)',
  original_bytes: 32044,
  bytes: 32044,
  duration_seconds: 2.5,
  sample_rate: 16000,
  channels: 2,
  generator: 'local-demo',
  model: 'local-demo',
  label: 'Local edit',
  note: 'Basic local filter: built-in determinism, no neural separation.',
  created_at: NOW,
  audio_url: '/api/clean/clips/cln-1',
  original_url: '/api/clean/clips/cln-1/original',
};

describe('Clean audio tool', () => {
  it('uploads stereo audio, runs a basic separation and shows before/after players', async () => {
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/clean/info', body: info },
      { path: '/api/clean/clips', body: { clips: [] } },
      {
        method: 'POST',
        path: '/api/clean/clips',
        status: 201,
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return clip;
        },
      },
    ]);
    const { user } = renderWithProviders(<CleanTool />, { route: '/clean' });
    await screen.findByRole('heading', { name: 'Clean up your audio locally' });
    const file = new File(['RIFFfake-wav'], 'voice.wav', { type: 'audio/wav' });
    await user.upload(screen.getByLabelText(/Audio file/), file);
    await user.click(screen.getByRole('radio', { name: /Remove center vocal/ }));
    expect(screen.getByRole('radio', { name: /Remove center vocal/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Clean audio' }));

    const result = await screen.findByRole('region', { name: 'Clean result' });
    expect(within(result).getByText('voice')).toBeInTheDocument();
    expect(within(result).getByText('Remove center vocal (basic) · 2.5s · 16000 Hz · stereo')).toBeInTheDocument();
    expect(within(result).getByText('Local edit')).toBeInTheDocument();
    const players = result.querySelectorAll('audio');
    expect(players).toHaveLength(2);
    expect(players[0]).toHaveAttribute('src', '/api/clean/clips/cln-1');
    expect(players[1]).toHaveAttribute('src', '/api/clean/clips/cln-1/original');
    expect(submitted).not.toBeNull();
    expect(submitted!.get('mode')).toBe('instrumental');
    expect((submitted!.get('audio') as File).name).toBe('voice.wav');
    expect(screen.getByRole('button', { name: 'Download WAV' })).toBeInTheDocument();
  });
});
