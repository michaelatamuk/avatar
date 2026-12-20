import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { AudioDescriptionStudio } from './AudioDescriptionStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const baseProject = {
  id: 'ad-1',
  title: 'Garden film',
  video_filename: 'ad-1-video.mp4',
  video_media_type: 'video/mp4',
  video_bytes: 13,
  duration_seconds: 0,
  cues: [] as Record<string, unknown>[],
  label: 'Synthetic narration',
  note: 'Local-only audio description: cues are written or edited by you.',
  narration_ready: false,
  narration_url: '',
  narration_bytes: 0,
  narration_duration_seconds: 0,
  narration_rendered_at: '',
  narration_language: 'en',
  narration_voice_id: 'default',
  narration_note: '',
  created_at: NOW,
  updated_at: NOW,
  video_url: '/api/audio-description/projects/ad-1/video',
  srt_url: '/api/audio-description/projects/ad-1/srt',
};

describe('Audio Description Studio', () => {
  it('uploads a clip, adds timed cues and synthesizes a local narration track', async () => {
    const state = { ...baseProject, cues: [] as Record<string, unknown>[] };
    const cue = {
      id: 'adc-1',
      order: 1,
      start_seconds: 1,
      end_seconds: 4,
      text: 'Morning light over the garden.',
    };
    let cueBody: Record<string, unknown> | null = null;
    const importBodies: Record<string, unknown>[] = [];
    const srtText = '1\n00:00:01,000 --> 00:00:04,000\nMorning light over the garden.\n';
    fetchMock = installFetchMock([
      { path: '/api/audio-description/projects/ad-1/srt', text: srtText },
      {
        path: '/api/audio-description/info',
        body: {
          label: 'Synthetic narration',
          local_only: true,
          video_types: ['video/mp4'],
          ffmpeg_available: false,
          note: 'Local ffmpeg was not found, so muxing narration into an MP4 is disabled.',
        },
      },
      { path: '/api/audio-description/projects', body: { projects: [] } },
      {
        method: 'POST',
        path: '/api/audio-description/projects',
        status: 201,
        body: state,
      },
      {
        method: 'POST',
        path: '/api/audio-description/projects/ad-1/cues',
        status: 201,
        body: (request: RecordedRequest) => {
          cueBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          state.cues = [cue];
          return cue;
        },
      },
      { path: '/api/audio-description/projects/ad-1', body: () => state },
      {
        method: 'PUT',
        path: '/api/audio-description/projects/ad-1',
        body: (request: RecordedRequest) => {
          const parsed = JSON.parse(String(request.body)) as Record<string, unknown>;
          state.title = String(parsed.title ?? '');
          return { ...state };
        },
      },
      {
        method: 'POST',
        path: '/api/audio-description/projects/ad-1/import-srt',
        body: (request: RecordedRequest) => {
          const parsed = JSON.parse(String(request.body)) as Record<string, unknown>;
          importBodies.push(parsed);
          const imported = [
            {
              id: 'adc-2',
              order: 2,
              start_seconds: 6,
              end_seconds: 8,
              text: 'A robin lands on the wall.',
            },
          ];
          state.cues = parsed.append ? [cue, ...imported] : imported;
          return { ...state, cues: [...state.cues] };
        },
      },
      {
        method: 'POST',
        path: '/api/audio-description/projects/ad-1/draft-cues',
        body: {
          ...state,
          cues: [
            cue,
            {
              id: 'adc-look',
              order: 2,
              start_seconds: 9,
              end_seconds: 11,
              text: 'Drafted from sampled frames.',
            },
          ],
          draft_note: 'Look sampled frames locally and drafted 1 cue.',
        },
      },
      {
        method: 'POST',
        path: '/api/audio-description/projects/ad-1/narration',
        body: {
          ...state,
          cues: [cue],
          narration_ready: true,
          narration_url: '/api/audio-description/projects/ad-1/narration',
          narration_bytes: 42000,
          narration_duration_seconds: 8,
          narration_rendered_at: NOW,
          narration_note: 'Narration track synthesized locally with TTS. It is not muxed into the video yet.',
        },
      },
    ]);
    const { user } = renderWithProviders(<AudioDescriptionStudio />, {
      route: '/studios/audio-description',
    });
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    await screen.findByRole('heading', { name: 'Describe a film for listeners' });

    const videoFile = new File(['fake-mp4-bytes'], 'garden.mp4', { type: 'video/mp4' });
    await user.upload(screen.getByLabelText(/Video/), videoFile);
    await user.type(screen.getByLabelText('Project title'), 'Garden film');
    await user.click(screen.getByRole('button', { name: 'Create project' }));

    const workspace = await screen.findByRole('region', {
      name: 'Audio description workspace',
    });
    expect(
      within(workspace).getByLabelText('Video: Garden film'),
    ).toHaveAttribute('src', '/api/audio-description/projects/ad-1/video');
    expect(
      within(workspace).getByRole('link', { name: 'Download SRT' }),
    ).toHaveAttribute('href', '/api/audio-description/projects/ad-1/srt');
    expect(
      within(workspace).getByRole('link', { name: 'Download cue sheet PDF' }),
    ).toHaveAttribute(
      'href',
      '/api/audio-description/projects/ad-1/export?format=pdf',
    );
    expect(
      within(workspace).getByRole('link', { name: 'Download project JSON' }),
    ).toHaveAttribute(
      'href',
      '/api/audio-description/projects/ad-1/export?format=json',
    );
    expect(
      within(workspace).getByRole('link', { name: 'Download cues CSV' }),
    ).toHaveAttribute(
      'href',
      '/api/audio-description/projects/ad-1/export?format=csv',
    );
    await user.click(within(workspace).getByRole('button', { name: 'Copy SRT' }));
    expect(writeText).toHaveBeenCalledWith(srtText);
    expect(await within(workspace).findByRole('button', { name: 'SRT copied' })).toBeInTheDocument();

    const form = screen.getByRole('region', { name: 'Add description cue' });
    await user.type(
      within(form).getByLabelText('Description text'),
      'Morning light over the garden.',
    );
    await user.click(within(form).getByRole('button', { name: 'Add cue' }));
    await screen.findByDisplayValue('Morning light over the garden.');
    expect(cueBody).toEqual({
      start_seconds: 1,
      end_seconds: 4,
      text: 'Morning light over the garden.',
    });

    const video = within(workspace).getByLabelText('Video: Garden film') as HTMLVideoElement;
    video.currentTime = 0.5;
    await user.click(screen.getByRole('button', { name: 'Preview at start' }));
    expect(video.currentTime).toBe(1);
    video.currentTime = 2.5;
    await user.click(
      within(form).getByRole('button', { name: 'Use current video time as start' }),
    );
    expect(within(form).getByLabelText('Start (s)')).toHaveValue(2.5);
    video.currentTime = 6;
    await user.click(within(form).getByRole('button', { name: 'Use current video time as end' }));
    expect(within(form).getByLabelText('End (s)')).toHaveValue(6);

    const cueCard = document.querySelector('[data-cue="adc-1"]') as HTMLElement;
    video.currentTime = 5.5;
    await user.click(
      within(cueCard).getByRole('button', { name: 'Use current video time as cue start' }),
    );
    expect(within(cueCard).getByLabelText('Start (s)')).toHaveValue(5.5);
    expect(within(cueCard).getByLabelText('End (s)')).toHaveValue(8.5);
    video.currentTime = 7;
    await user.click(
      within(cueCard).getByRole('button', { name: 'Use current video time as cue end' }),
    );
    expect(within(cueCard).getByLabelText('End (s)')).toHaveValue(7);

    await user.type(
      within(form).getByLabelText('SRT subtitles'),
      '1\n00:00:06,000 --> 00:00:08,000\nA robin lands on the wall.',
    );
    await user.click(within(form).getByRole('button', { name: 'Import SRT cues' }));
    await screen.findByDisplayValue('A robin lands on the wall.');
    expect(importBodies[0]).toEqual({
      srt: '1\n00:00:06,000 --> 00:00:08,000\nA robin lands on the wall.',
      append: true,
    });
    expect(screen.getByDisplayValue('Morning light over the garden.')).toBeInTheDocument();

    await user.click(within(form).getByLabelText(/Append to existing cues/));
    await user.type(
      within(form).getByLabelText('SRT subtitles'),
      '1\n00:00:10,000 --> 00:00:12,000\nOnly cue.',
    );
    await user.click(within(form).getByRole('button', { name: 'Import SRT cues' }));
    await waitFor(() => expect(importBodies).toHaveLength(2));
    await waitFor(() =>
      expect(screen.queryByDisplayValue('Morning light over the garden.')).not.toBeInTheDocument(),
    );
    expect(importBodies[1]).toMatchObject({ append: false });
    expect(screen.getByDisplayValue('A robin lands on the wall.')).toBeInTheDocument();

    await user.upload(
      within(form).getByLabelText(/Choose SRT file/),
      new File(['1\n00:00:14,000 --> 00:00:16,000\nCrowd cheers.'], 'cues.srt', {
        type: 'text/plain',
      }),
    );
    await waitFor(() =>
      expect(within(form).getByLabelText('SRT subtitles')).toHaveValue(
        '1\n00:00:14,000 --> 00:00:16,000\nCrowd cheers.',
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Generate narration' }));
    const narration = await within(workspace).findByLabelText('Narration track: Garden film');
    expect(narration).toHaveAttribute('src', '/api/audio-description/projects/ad-1/narration');
    expect(within(workspace).getByText(/8s · 41 KB · voice default/)).toBeInTheDocument();
    expect(
      within(workspace).getByRole('link', { name: 'Download narration WAV' }),
    ).toHaveAttribute('href', '/api/audio-description/projects/ad-1/narration');
    expect(
      within(workspace).getByRole('button', { name: 'Mux narration into MP4' }),
    ).toBeDisabled();
    expect(within(workspace).getByText(/Local ffmpeg was not found/)).toBeInTheDocument();

    await user.click(within(workspace).getByRole('button', { name: 'Rename project' }));
    const titleInput = within(workspace).getByLabelText('Project title');
    expect(titleInput).toHaveValue('Garden film');
    await user.clear(titleInput);
    await user.type(titleInput, 'Garden film evening');
    await user.click(within(workspace).getByRole('button', { name: 'Save title' }));
    expect(
      await within(workspace).findByRole('heading', { name: 'Garden film evening' }),
    ).toBeInTheDocument();
    const renameCall = [...fetchMock.calls]
      .reverse()
      .find((call) => call.method === 'PUT' && call.url === '/api/audio-description/projects/ad-1');
    expect(JSON.parse(String(renameCall?.body))).toEqual({ title: 'Garden film evening' });

    await user.click(within(form).getByRole('button', { name: 'Draft cues with Look' }));
    expect(
      await within(workspace).findByText('Look sampled frames locally and drafted 1 cue.'),
    ).toBeInTheDocument();
    expect(await screen.findByDisplayValue('Drafted from sampled frames.')).toBeInTheDocument();
  });
});
