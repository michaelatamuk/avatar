import { afterEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { KaraokeStudio } from './KaraokeStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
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
    fetchMock = installFetchMock([
      { path: '/api/karaoke/projects', body: { projects: [] } },
      { path: '/api/sing/songs', body: { songs: [] } },
      { method: 'POST', path: '/api/karaoke/projects', status: 201, body: project },
      {
        method: 'PUT',
        path: '/api/karaoke/projects/kar-1',
        body: (request: RecordedRequest) => {
          updateBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...project,
            lyrics_raw: '[00:20.00]Updated line',
            synced: true,
            lines: [{ id: 'kln-001', start_seconds: 20, text: 'Updated line' }],
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<KaraokeStudio />, {
      route: '/studios/karaoke',
    });
    await screen.findByRole('heading', { name: 'Sing along with synced lyrics' });
    await user.type(screen.getByLabelText('Project title'), 'Lantern Song');
    await user.upload(
      screen.getByLabelText(/Or upload audio/),
      new File(['RIFFfake'], 'lantern.wav', { type: 'audio/wav' }),
    );
    const lyricsField = screen.getByLabelText(/Lyrics/);
    await user.click(lyricsField);
    await user.paste('[00:05.00]First line\n[00:12.50]Second line');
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
    expect(within(player).getByRole('link', { name: 'Download SRT' })).toHaveAttribute(
      'href',
      '/api/karaoke/projects/kar-1/export?format=srt',
    );
    expect(within(player).getByRole('link', { name: 'Download lyric sheet PDF' })).toHaveAttribute(
      'href',
      '/api/karaoke/projects/kar-1/export?format=pdf',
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
    expect(updateBody).toEqual({ lyrics: '[00:20.00]Updated line' });
  });
});
