import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { AnimateStudio } from './AnimateStudio';

const NOW = '2026-01-15T10:00:00Z';

const catalog = {
  motions: [
    {
      id: 'alive',
      title: 'Alive',
      description: 'Gentle breathing and a soft sway — a living portrait loop.',
    },
    { id: 'nod', title: 'Nod', description: 'A warm greeting nod.' },
    { id: 'smile', title: 'Smile', description: 'A bright smile with a slight head tilt.' },
  ],
  aspects: [
    { id: '1:1', width: 512, height: 512 },
    { id: '16:9', width: 640, height: 360 },
  ],
  label: 'AI-generated',
  local_only: true,
  seconds: 4,
  fps: 12,
  worker: {
    worker_configured: false,
    worker_local: false,
    worker_animate_available: false,
    worker_model: '',
    worker_error: null,
  },
  note: 'Animate runs only on this machine: a local diffusers video worker when available, otherwise the built-in local renderer.',
};

const createdVideo = {
  id: 'ani-1',
  motion: 'smile',
  motion_title: 'Smile',
  aspect: '16:9',
  width: 640,
  height: 360,
  seconds: 4,
  fps: 12,
  frames: 49,
  format: 'mp4',
  generator: 'local-demo',
  model: 'local-demo',
  label: 'AI-generated',
  note: 'Local demo motion; enable the GPU video worker for real image-to-video animation.',
  persona_id: '',
  reference_used: true,
  created_at: NOW,
  video_url: '/api/animate/videos/ani-1',
};

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
  vi.restoreAllMocks();
});

describe('Animate', () => {
  it('animates an uploaded photo locally and shows the AI label', async () => {
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/animate/presets', body: catalog },
      { path: '/api/animate/videos', body: { videos: [] } },
      {
        method: 'POST',
        path: '/api/animate/videos',
        status: 201,
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return createdVideo;
        },
      },
    ]);
    const { user } = renderWithProviders(<AnimateStudio />, { route: '/animate' });
    expect(
      await screen.findByRole('heading', { name: 'Bring your photo to life.' }),
    ).toBeInTheDocument();
    expect(await screen.findByText(/runs only on this machine/i)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Motion'), 'smile');
    expect(screen.getByText('A bright smile with a slight head tilt.')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Aspect'), '16:9');
    const file = new File(['fake-png'], 'portrait.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Or upload a photo to animate'), file);
    expect(screen.getByText('portrait.png')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Animate photo' }));

    const preview = await screen.findByLabelText('AI-generated animation: Smile');
    expect(preview.tagName).toBe('VIDEO');
    expect(preview).toHaveAttribute('src', '/api/animate/videos/ani-1');
    const result = within(screen.getByRole('region', { name: 'Animate result' }));
    expect(result.getByText('AI-generated')).toBeInTheDocument();
    expect(result.getByText('Smile')).toBeInTheDocument();
    expect(result.getByText('Local demo motion')).toBeInTheDocument();
    expect(
      result.getByText(
        'Local demo motion; enable the GPU video worker for real image-to-video animation.',
      ),
    ).toBeInTheDocument();
    expect(result.getByRole('button', { name: 'Download video' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Open animation: Smile 16:9' }),
    ).toBeInTheDocument();

    expect(submitted).not.toBeNull();
    expect(submitted!.get('motion')).toBe('smile');
    expect(submitted!.get('aspect')).toBe('16:9');
    expect((submitted!.get('reference') as File).name).toBe('portrait.png');

    await waitFor(() => expect(screen.queryByText('portrait.png')).not.toBeInTheDocument());
  });

  it('switches between saved animations and deletes one', async () => {
    const second = {
      ...createdVideo,
      id: 'ani-2',
      motion: 'nod',
      motion_title: 'Nod',
      aspect: '1:1',
      width: 512,
      height: 512,
      format: 'gif',
      video_url: '/api/animate/videos/ani-2',
    };
    fetchMock = installFetchMock([
      { path: '/api/animate/presets', body: catalog },
      { path: '/api/animate/videos', body: { videos: [createdVideo, second] } },
      { method: 'DELETE', path: '/api/animate/videos/ani-1', status: 204 },
    ]);
    const { user } = renderWithProviders(<AnimateStudio />, { route: '/animate' });

    expect(
      await screen.findByLabelText('AI-generated animation: Smile'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open animation: Nod 1:1' }));
    const gifPreview = await screen.findByAltText('AI-generated animation: Nod');
    expect(gifPreview.tagName).toBe('IMG');
    expect(screen.getByRole('button', { name: 'Download GIF' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open animation: Smile 16:9' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    expect(await screen.findByAltText('AI-generated animation: Nod')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Open animation: Smile 16:9' }),
    ).not.toBeInTheDocument();
    expect(fetchMock.calls.some((call) => call.method === 'DELETE')).toBe(true);
  });
});
