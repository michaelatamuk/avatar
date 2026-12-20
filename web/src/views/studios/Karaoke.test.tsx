import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';

const personaMocks = vi.hoisted(() => ({
  state: null as null | { personas: { id: string; name: string }[] },
}));

vi.mock('../../state/PersonasProvider', () => ({
  usePersonasOptional: () => personaMocks.state,
}));

import { KaraokeStudio } from './KaraokeStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
  personaMocks.state = null;
});

const NOW = '2026-01-15T10:00:00Z';

const project = {
  id: 'kar-1',
  title: 'Lantern Song',
  source_type: 'upload',
  song_id: '',
  audio_url: '/api/karaoke/projects/kar-1/audio',
  instrumental_ready: true,
  instrumental_note: 'Basic center-channel instrumental made locally with Clean (not neural stems).',
  instrumental_url: '/api/karaoke/projects/kar-1/instrumental',
  lyrics_raw: '[00:05.00]First line\n[00:12.50]Second line',
  synced: true,
  lines: [
    { id: 'kln-001', start_seconds: 5, text: 'First line' },
    { id: 'kln-002', start_seconds: 12.5, text: 'Second line' },
  ],
  consent_confirmed: true,
  label: 'Karaoke - local',
  note: 'Karaoke playback and synced lyrics are local.',
  conversion_note: 'AI cover conversion is not applied in this slice.',
  created_at: NOW,
  updated_at: NOW,
  lrc_url: '/api/karaoke/projects/kar-1/export?format=lrc',
  srt_url: '/api/karaoke/projects/kar-1/export?format=srt',
};

describe('Karaoke Studio', () => {
  it('prepares a stereo WAV karaoke project and shows synced lines with LRC/SRT links', async () => {
    let updateBody: Record<string, unknown> | null = null;
    const lrcText = '[00:05.00]First line\n[00:12.50]Second line\n';
    fetchMock = installFetchMock([
      { path: '/api/karaoke/projects/kar-1/export?format=lrc', text: lrcText },
      { path: '/api/karaoke/projects', body: { projects: [] } },
      { path: '/api/sing/songs', body: { songs: [] } },
      { method: 'POST', path: '/api/karaoke/projects', status: 201, body: project },
      {
        method: 'PUT',
        path: '/api/karaoke/projects/kar-1',
        body: (request: RecordedRequest) => {
          const parsed = JSON.parse(String(request.body)) as Record<string, unknown>;
          updateBody = parsed;
          const raw = String(parsed.lyrics ?? '');
          const lines: { id: string; start_seconds: number; text: string }[] = [];
          for (const rawLine of raw.split('\n')) {
            const match = /^\[(\d{2}):(\d{2}\.\d{2})\](.*)$/.exec(rawLine.trim());
            if (!match) continue;
            lines.push({
              id: `kln-${lines.length + 1}`,
              start_seconds: Number(match[1]) * 60 + Number(match[2]),
              text: match[3],
            });
          }
          lines.sort((a, b) => a.start_seconds - b.start_seconds);
          return {
            ...project,
            title:
              typeof parsed.title === 'string' && parsed.title.trim()
                ? parsed.title
                : project.title,
            lyrics_raw: raw,
            synced: true,
            lines,
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<KaraokeStudio />, {
      route: '/studios/karaoke',
    });
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    await screen.findByRole('heading', { name: 'Sing along with synced lyrics' });
    await user.type(screen.getByLabelText('Project title'), 'Lantern Song');
    await user.upload(
      screen.getByLabelText(/Or upload audio/),
      new File(['RIFFfake'], 'lantern.wav', { type: 'audio/wav' }),
    );
    const lyricsField = screen.getByLabelText(/Lyrics/);
    await user.click(lyricsField);
    await user.paste('[00:05.00]First line\n[00:12.50]Second line');
    await user.upload(
      screen.getByLabelText(/Load lyrics from LRC, SRT or text file/),
      new File(['[00:05.00]First line\n[00:12.50]Second line'], 'lantern.lrc', {
        type: 'text/plain',
      }),
    );
    await waitFor(() =>
      expect(lyricsField).toHaveValue('[00:05.00]First line\n[00:12.50]Second line'),
    );
    await user.click(screen.getByRole('button', { name: 'Create karaoke project' }));

    const player = await screen.findByRole('region', { name: 'Karaoke player' });
    expect(within(player).getByLabelText('Karaoke audio: Lantern Song')).toHaveAttribute(
      'src',
      '/api/karaoke/projects/kar-1/audio',
    );
    expect(within(player).getByText('First line')).toBeInTheDocument();
    expect(within(player).getByText('Second line')).toBeInTheDocument();
    expect(within(player).getByRole('link', { name: 'Download LRC' })).toHaveAttribute(
      'href',
      '/api/karaoke/projects/kar-1/export?format=lrc',
    );
    await user.click(within(player).getByRole('button', { name: 'Copy LRC' }));
    expect(writeText).toHaveBeenCalledWith(lrcText);
    expect(await within(player).findByRole('button', { name: 'LRC copied' })).toBeInTheDocument();
    expect(within(player).getByRole('link', { name: 'Download SRT' })).toHaveAttribute(
      'href',
      '/api/karaoke/projects/kar-1/export?format=srt',
    );
    expect(within(player).getByRole('link', { name: 'Download lyric sheet PDF' })).toHaveAttribute(
      'href',
      '/api/karaoke/projects/kar-1/export?format=pdf',
    );
    expect(within(player).getByRole('link', { name: 'Download project JSON' })).toHaveAttribute(
      'href',
      '/api/karaoke/projects/kar-1/export?format=json',
    );
    await user.click(within(player).getByRole('button', { name: 'Switch to instrumental' }));
    expect(within(player).getByLabelText('Karaoke audio: Lantern Song')).toHaveAttribute(
      'src',
      '/api/karaoke/projects/kar-1/instrumental',
    );
    expect(within(player).getByText(/AI cover conversion is not applied/)).toBeInTheDocument();
    expect(
      within(player).getByRole('button', { name: /Consent recorded/ }),
    ).toBeInTheDocument();

    const secondLine = within(player).getByRole('button', { name: /Second line/ });
    await user.click(secondLine);
    expect(secondLine.closest('li')).toHaveClass('is-active');
    const audio = within(player).getByLabelText('Karaoke audio: Lantern Song');
    expect((audio as HTMLAudioElement).currentTime).toBe(12.5);

    const lyricsEditor = within(player).getByLabelText(/Edit lyrics and timing/);
    expect((lyricsEditor as HTMLTextAreaElement).value).toBe(
      '[00:05.00]First line\n[00:12.50]Second line',
    );
    await user.clear(lyricsEditor);
    await user.click(lyricsEditor);
    await user.paste('[00:20.00]Updated line');
    await user.click(within(player).getByRole('button', { name: 'Save lyrics' }));
    expect(await within(player).findByText('Updated line')).toBeInTheDocument();
    expect(updateBody).toEqual({
      title: 'Lantern Song',
      lyrics: '[00:20.00]Updated line',
    });

    const currentAudio = within(player).getByLabelText(
      'Karaoke audio: Lantern Song',
    ) as HTMLAudioElement;
    currentAudio.currentTime = 33.4;
    await user.click(
      within(player).getByRole('button', {
        name: 'Sync line at 20.0s to current playback time',
      }),
    );
    expect(updateBody).toEqual({ lyrics: '[00:33.40]Updated line' });
    expect(await within(player).findByText('33.4s')).toBeInTheDocument();
    await waitFor(() =>
      expect(within(player).getByLabelText(/Edit lyrics and timing/)).toHaveValue(
        '[00:33.40]Updated line',
      ),
    );

    const titleInput = within(player).getByLabelText('Project title');
    expect(titleInput).toHaveValue('Lantern Song');
    await user.clear(titleInput);
    await user.type(titleInput, 'Lantern Song Two');
    await user.click(within(player).getByRole('button', { name: 'Save lyrics' }));
    await waitFor(() =>
      expect(updateBody).toEqual({
        title: 'Lantern Song Two',
        lyrics: '[00:33.40]Updated line',
      }),
    );
    expect(
      await within(player).findByRole('heading', { name: 'Lantern Song Two' }),
    ).toBeInTheDocument();

    await user.click(within(player).getByRole('button', { name: 'Shift all +0.5s' }));
    await waitFor(() =>
      expect(updateBody).toEqual({ lyrics: '[00:33.90]Updated line' }),
    );
    expect(await within(player).findByText('33.9s')).toBeInTheDocument();
    await user.click(within(player).getByRole('button', { name: 'Shift all -0.5s' }));
    await waitFor(() =>
      expect(updateBody).toEqual({ lyrics: '[00:33.40]Updated line' }),
    );
    expect(await within(player).findByText('33.4s')).toBeInTheDocument();
  });
});


describe('Karaoke AI cover', () => {
  it('generates and plays an AI cover only when the local worker is available', async () => {
    const covered = {
      ...project,
      cover_ready: true,
      cover_url: '/api/karaoke/projects/kar-1/cover',
      cover_bytes: 32000,
      cover_rendered_at: NOW,
      cover_generator: 'worker-model',
      cover_model: 'seed-vc',
      cover_label: 'AI cover',
      cover_note: 'AI cover vocal generated locally with the worker voice-conversion model.',
      cover_voice_id: 'default',
    };
    fetchMock = installFetchMock([
      {
        path: '/api/karaoke/info',
        body: {
          audio_types: ['audio/wav'],
          label: 'Karaoke - local',
          local_only: true,
          conversion_available: true,
          worker: { worker_voice_convert_available: true, worker_model: 'seed-vc' },
          note: 'Karaoke runs locally.',
        },
      },
      { path: '/api/karaoke/projects', body: { projects: [project] } },
      { path: '/api/sing/songs', body: { songs: [] } },
      {
        method: 'POST',
        path: '/api/karaoke/projects/kar-1/cover',
        status: 201,
        body: covered,
      },
    ]);
    const { user } = renderWithProviders(<KaraokeStudio />, { route: '/studios/karaoke' });
    await screen.findByRole('region', { name: 'Karaoke player' });
    await user.click(screen.getByRole('button', { name: 'Generate AI cover vocal' }));
    const coverAudio = await screen.findByLabelText('AI cover: Lantern Song');
    expect(coverAudio).toHaveAttribute('src', '/api/karaoke/projects/kar-1/cover');
    expect(screen.getByText('AI cover (local worker)')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Download AI cover WAV' }),
    ).toHaveAttribute('href', '/api/karaoke/projects/kar-1/cover');
    expect(
      fetchMock.calls.some(
        (call) =>
          call.method === 'POST' && call.url === '/api/karaoke/projects/kar-1/cover',
      ),
    ).toBe(true);
  });
});

describe('Karaoke lip-sync clip', () => {
  it('generates a lip-sync clip for a persona and shows the video and download link', async () => {
    personaMocks.state = {
      personas: [
        { id: 'per-1', name: 'Mara' },
        { id: 'per-2', name: 'Noor' },
      ],
    };
    let lipSyncForm: FormData | null = null;
    const withClip = {
      ...project,
      clip_ready: true,
      clip_url: '/api/karaoke/projects/kar-1/clip',
      clip_bytes: 64000,
      clip_label: 'AI-generated lip-sync',
      clip_persona_id: 'per-2',
      clip_persona_name: 'Noor',
      clip_note: 'Lip-sync clip rendered locally with the MuseTalk worker.',
      clip_rendered_at: NOW,
    };
    fetchMock = installFetchMock([
      {
        path: '/api/karaoke/info',
        body: {
          audio_types: ['audio/wav'],
          label: 'Karaoke - local',
          local_only: true,
          conversion_available: false,
          note: 'Karaoke runs locally.',
        },
      },
      { path: '/api/karaoke/projects', body: { projects: [project] } },
      { path: '/api/sing/songs', body: { songs: [] } },
      {
        method: 'POST',
        path: '/api/karaoke/projects/kar-1/lipsync',
        body: (request: RecordedRequest) => {
          lipSyncForm = request.body as FormData;
          return withClip;
        },
      },
    ]);
    const { user } = renderWithProviders(<KaraokeStudio />, { route: '/studios/karaoke' });
    const player = await screen.findByRole('region', { name: 'Karaoke player' });
    const personaSelect = within(player).getByLabelText('Lip-sync persona');
    expect(within(personaSelect).getByRole('option', { name: 'Mara' })).toBeInTheDocument();
    await user.selectOptions(personaSelect, 'per-2');
    await user.click(within(player).getByRole('button', { name: 'Make lip-sync clip' }));

    const video = await within(player).findByLabelText('AI-generated lip-sync: Lantern Song');
    expect(video).toHaveAttribute('src', `/api/karaoke/projects/kar-1/clip?t=${NOW}`);
    expect(lipSyncForm).not.toBeNull();
    expect(lipSyncForm!.get('persona_id')).toBe('per-2');
    expect(
      fetchMock.calls.some(
        (call) =>
          call.method === 'POST' && call.url === '/api/karaoke/projects/kar-1/lipsync',
      ),
    ).toBe(true);
    expect(within(player).getByText('AI-generated lip-sync')).toBeInTheDocument();
    expect(
      within(player).getByText('Lip-sync clip rendered locally with the MuseTalk worker.'),
    ).toBeInTheDocument();
    const download = within(player).getByRole('link', { name: 'Download lip-sync clip' });
    expect(download).toHaveAttribute('href', '/api/karaoke/projects/kar-1/clip');
    expect(download).toHaveAttribute('download', 'kar-1-lipsync.mp4');
  });

  it('shows a hint when there are no personas for lip-sync', async () => {
    personaMocks.state = { personas: [] };
    fetchMock = installFetchMock([
      { path: '/api/karaoke/info', status: 500, body: { detail: 'offline' } },
      { path: '/api/karaoke/projects', body: { projects: [project] } },
      { path: '/api/sing/songs', body: { songs: [] } },
    ]);
    renderWithProviders(<KaraokeStudio />, { route: '/studios/karaoke' });
    const player = await screen.findByRole('region', { name: 'Karaoke player' });
    expect(
      within(player).getByText('Create a persona first to make a lip-sync clip.'),
    ).toBeInTheDocument();
    expect(within(player).getByRole('button', { name: 'Make lip-sync clip' })).toBeDisabled();
  });
});
