import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { ShortsStudio } from './ShortsStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const clip = {
  id: 'shc-1',
  order: 1,
  title: 'Opening hook',
  start_seconds: 10,
  end_seconds: 25,
  caption: 'Here is the one idea that changed everything.',
  rendered: false,
  render_url: '',
  render_bytes: 0,
  rendered_at: '',
};

const project = {
  id: 'sh-1',
  title: 'Long talk',
  media_url: '/api/shorts/projects/sh-1/media',
  media_media_type: 'video/mp4',
  duration_seconds: 0,
  clips: [clip],
  ffmpeg_available: false,
  label: 'Shorts - local',
  note: 'Local-only clip planning: markers, JSON plan and caption SRT export work offline.',
  created_at: NOW,
  updated_at: NOW,
  plan_url: '/api/shorts/projects/sh-1/export?format=json',
  srt_url: '/api/shorts/projects/sh-1/export?format=srt',
};

describe('Shorts Studio', () => {
  it('plans clips offline and disables rendering honestly without ffmpeg', async () => {
    const suggestion = {
      id: 'shs-1',
      order: 1,
      title: 'We agreed to launch Friday',
      start_seconds: 2,
      end_seconds: 8,
      caption: 'We agreed to launch on Friday.',
    };
    let srtBody: Record<string, unknown> | null = null;
    let clipEditBody: Record<string, unknown> | null = null;
    const captionsSrt = '1\n00:00:10,000 --> 00:00:25,000\nHere is the one idea.\n';
    const transcribed = {
      ...project,
      transcript: 'We agreed to launch on Friday. Mara will send the list.',
      transcript_language: 'en',
      suggestions: [suggestion],
    };
    const suggestionClip = {
      id: 'shc-2',
      order: 2,
      title: suggestion.title,
      start_seconds: 2,
      end_seconds: 8,
      caption: suggestion.caption,
      rendered: false,
      render_url: '',
      render_bytes: 0,
      rendered_at: '',
    };
    fetchMock = installFetchMock([
      { path: '/api/shorts/projects/sh-1/export?format=srt', text: captionsSrt },
      {
        path: '/api/shorts/info',
        body: {
          ffmpeg_available: false,
          media_types: ['video/mp4'],
          label: 'Shorts - local',
          local_only: true,
          note: 'Rendering needs local ffmpeg. Local ffmpeg was not found, so rendering is disabled.',
        },
      },
      { path: '/api/shorts/projects', body: { projects: [] } },
      { method: 'POST', path: '/api/shorts/projects', status: 201, body: project },
      { method: 'POST', path: '/api/shorts/projects/sh-1/transcribe', body: transcribed },
      {
        method: 'POST',
        path: '/api/shorts/projects/sh-1/analyze',
        body: {
          ...project,
          visual_analysis_note: 'Look sampled 4 frames locally and suggested visual moments.',
          suggestions: [
            {
              id: 'shs-visual',
              order: 1,
              title: 'Visual opening',
              start_seconds: 3,
              end_seconds: 7,
              caption: 'Close-up on the whiteboard.',
            },
          ],
        },
      },
      { method: 'POST', path: '/api/shorts/projects/sh-1/clips', status: 201, body: suggestionClip },
      {
        method: 'DELETE',
        path: '/api/shorts/projects/sh-1/suggestions',
        body: { ...transcribed, suggestions: [] },
      },
      {
        method: 'PUT',
        path: '/api/shorts/projects/sh-1/clips/shc-1',
        body: (request: RecordedRequest) => {
          clipEditBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...clip,
            title: 'Opening hook v2',
            end_seconds: 30,
            caption: 'New caption.',
          };
        },
      },
      {
        method: 'POST',
        path: '/api/shorts/projects/sh-1/suggestions/import-srt',
        body: (request: RecordedRequest) => {
          srtBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...project,
            suggestions: [
              {
                id: 'shs-imported',
                order: 1,
                title: 'Imported moment',
                start_seconds: 12,
                end_seconds: 16,
                caption: 'Imported moment caption.',
              },
            ],
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<ShortsStudio />, { route: '/studios/shorts' });
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    await screen.findByRole('heading', { name: 'Cut vertical moments from a long clip' });
    await screen.findByText(/Local ffmpeg not found/);

    await user.upload(
      screen.getByLabelText(/Video or audio/),
      new File(['fake-mp4'], 'talk.mp4', { type: 'video/mp4' }),
    );
    await user.type(screen.getByLabelText('Project title'), 'Long talk');
    await user.click(screen.getByRole('button', { name: 'Create project' }));

    const workspace = await screen.findByRole('region', { name: 'Shorts workspace' });
    expect(within(workspace).getByLabelText('Source video: Long talk')).toHaveAttribute(
      'src',
      '/api/shorts/projects/sh-1/media',
    );
    expect(within(workspace).getByText(/Opening hook/)).toBeInTheDocument();
    expect(within(workspace).getByText('10s – 25s')).toBeInTheDocument();
    expect(within(workspace).getByRole('link', { name: 'Download clip plan JSON' })).toHaveAttribute(
      'href',
      '/api/shorts/projects/sh-1/export?format=json',
    );
    expect(within(workspace).getByRole('link', { name: 'Download captions SRT' })).toHaveAttribute(
      'href',
      '/api/shorts/projects/sh-1/export?format=srt',
    );
    expect(within(workspace).getByRole('link', { name: 'Download clips CSV' })).toHaveAttribute(
      'href',
      '/api/shorts/projects/sh-1/export?format=csv',
    );
    await user.click(within(workspace).getByRole('button', { name: 'Copy captions SRT' }));
    expect(writeText).toHaveBeenCalledWith(captionsSrt);
    expect(
      await within(workspace).findByRole('button', { name: 'Captions SRT copied' }),
    ).toBeInTheDocument();
    await user.click(within(workspace).getByRole('button', { name: 'Copy clip list' }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Long talk - clip list'));
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('1. 10s - 25s Opening hook'),
    );
    expect(
      await within(workspace).findByRole('button', { name: 'Clip list copied' }),
    ).toBeInTheDocument();
    expect(within(workspace).getByRole('button', { name: 'Render 9:16 clip' })).toBeDisabled();
    expect(within(workspace).getByText(/ffmpeg not found/)).toBeInTheDocument();

    await user.click(within(workspace).getByRole('button', { name: 'Preview clip' }));
    const sourceVideo = within(workspace).getByLabelText(
      'Source video: Long talk',
    ) as HTMLVideoElement;
    expect(sourceVideo.currentTime).toBe(10);
    expect(within(workspace).getByRole('button', { name: 'Playing preview…' })).toBeInTheDocument();

    await user.click(
      within(workspace).getByRole('button', { name: 'Transcribe & suggest clips' }),
    );
    expect(await within(workspace).findByText(/Suggested moments/)).toBeInTheDocument();
    expect(within(workspace).getByText(/Local transcript \(en\)/)).toBeInTheDocument();
    expect(within(workspace).getByText('We agreed to launch Friday')).toBeInTheDocument();
    await user.click(within(workspace).getByRole('button', { name: 'Add as clip' }));
    expect(
      await within(workspace).findByText(/We agreed to launch Friday/),
    ).toBeInTheDocument();
    expect(within(workspace).getByText('2s – 8s')).toBeInTheDocument();
    const clipCall = [...fetchMock.calls]
      .reverse()
      .find((call) => call.method === 'POST' && call.url.endsWith('/clips'));
    expect(JSON.parse(String(clipCall?.body))).toMatchObject({ suggestion_id: 'shs-1' });

    await user.click(
      within(workspace).getByRole('button', { name: 'Transcribe & suggest clips' }),
    );
    expect(await within(workspace).findByText(/Suggested moments/)).toBeInTheDocument();
    await user.click(within(workspace).getByRole('button', { name: 'Dismiss suggestions' }));
    await waitFor(() =>
      expect(within(workspace).queryByText(/Suggested moments/)).not.toBeInTheDocument(),
    );

    await user.type(
      within(workspace).getByLabelText('SRT captions'),
      '1\n00:00:12,000 --> 00:00:16,000\nImported moment.',
    );
    await user.click(within(workspace).getByRole('button', { name: 'Import SRT suggestions' }));
    expect(await within(workspace).findByText('Imported moment')).toBeInTheDocument();
    expect(within(workspace).getByText('Imported moment caption.')).toBeInTheDocument();
    expect(srtBody).toEqual({
      srt: '1\n00:00:12,000 --> 00:00:16,000\nImported moment.',
    });

    await user.upload(
      within(workspace).getByLabelText(/Choose SRT file/),
      new File(['1\n00:00:20,000 --> 00:00:24,000\nFrom a file.'], 'clips.srt', {
        type: 'text/plain',
      }),
    );
    await waitFor(() =>
      expect(within(workspace).getByLabelText('SRT captions')).toHaveValue(
        '1\n00:00:20,000 --> 00:00:24,000\nFrom a file.',
      ),
    );

    const clipCard = workspace.querySelector('[data-clip="shc-1"]') as HTMLElement;
    await user.click(within(clipCard).getByRole('button', { name: 'Edit clip' }));
    expect(within(clipCard).getByLabelText('Clip title')).toHaveValue('Opening hook');
    expect(within(clipCard).getByLabelText('Start (s)')).toHaveValue(10);
    expect(within(clipCard).getByLabelText('End (s)')).toHaveValue(25);
    expect(within(clipCard).getByLabelText('Caption')).toHaveValue(
      'Here is the one idea that changed everything.',
    );
    await user.clear(within(clipCard).getByLabelText('Clip title'));
    await user.type(within(clipCard).getByLabelText('Clip title'), 'Opening hook v2');
    const endField = within(clipCard).getByLabelText('End (s)');
    await user.clear(endField);
    await user.type(endField, '30');
    await user.clear(within(clipCard).getByLabelText('Caption'));
    await user.type(within(clipCard).getByLabelText('Caption'), 'New caption.');
    await user.click(within(clipCard).getByRole('button', { name: 'Save clip' }));
    expect(await within(clipCard).findByText(/Opening hook v2/)).toBeInTheDocument();
    expect(
      within(clipCard).getByText((content) => content.includes('10s') && content.includes('30s')),
    ).toBeInTheDocument();
    expect(within(clipCard).getByText('New caption.')).toBeInTheDocument();
    expect(clipEditBody).toEqual({
      title: 'Opening hook v2',
      start_seconds: 10,
      end_seconds: 30,
      caption: 'New caption.',
    });

    await user.click(within(workspace).getByRole('button', { name: 'Analyze visuals (Look)' }));
    expect(
      await within(workspace).findByText(
        'Look sampled 4 frames locally and suggested visual moments.',
      ),
    ).toBeInTheDocument();
    expect(within(workspace).getByText('Visual opening')).toBeInTheDocument();
    const analyzeCall = [...fetchMock.calls]
      .reverse()
      .find((call) => call.method === 'POST' && call.url.endsWith('/analyze'));
    expect(analyzeCall).toBeTruthy();
    expect(
      within(workspace).getByRole('link', { name: 'Download share pack (JSON)' }),
    ).toHaveAttribute('href', '/api/shorts/projects/sh-1/pack');
    expect(
      within(workspace).getByRole('link', { name: 'Open Dub Studio' }),
    ).toHaveAttribute('href', '/studios/dub');
  });
});
