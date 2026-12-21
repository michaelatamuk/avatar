import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { Avatar3DPanel } from './Avatar3DPanel';
import { CaptureTourPanel } from './CaptureTourPanel';
import { ErasePanel } from './ErasePanel';

const NOW = '2026-01-15T10:00:00Z';

describe('Heavy workers: video erase, 3D capture and 2.5D avatar clip', () => {
  it('erases a video with a static mask and shows the MP4 result', async () => {
    let body: FormData | null = null;
    installFetchMock([
      {
        method: 'POST',
        path: '/api/erase/videos',
        status: 201,
        body: (request: RecordedRequest) => {
          body = request.body as FormData;
          return {
            id: 'erv-1',
            filename: 'clip.mp4',
            bytes: 4096,
            format: 'mp4',
            video_url: '/api/erase/videos/erv-1',
            download_url: '/api/erase/videos/erv-1/download',
            label: 'Local LaMa video inpainting (per-frame fallback)',
            note: 'Inpainted frame-by-frame with SimpleLama and a static mask; output is silent.',
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<ErasePanel />, { route: '/tools' });
    await screen.findByRole('heading', { name: 'Remove an object from an image or video' });
    await user.upload(
      screen.getByLabelText('Media to erase'),
      new File(['fake-mp4'], 'clip.mp4', { type: 'video/mp4' }),
    );
    await user.upload(
      screen.getByLabelText('Mask image'),
      new File(['fake-mask'], 'mask.png', { type: 'image/png' }),
    );
    await user.click(screen.getByRole('button', { name: 'Erase object' }));
    const result = await screen.findByLabelText('Erase result');
    expect((body!.get('video') as File).name).toBe('clip.mp4');
    expect((body!.get('mask') as File).name).toBe('mask.png');
    expect(within(result).getByLabelText('Erased video')).toHaveAttribute(
      'src',
      '/api/erase/videos/erv-1',
    );
    expect(within(result).getByRole('link', { name: 'Download MP4' })).toHaveAttribute(
      'href',
      '/api/erase/videos/erv-1/download',
    );
  });

  it('reconstructs a depth point-cloud GLB from a capture space', async () => {
    installFetchMock([
      {
        path: '/api/capture/info',
        body: {
          max_photos: 6,
          label: '360 photo tour fallback',
          local_only: true,
          photo_tour_fallback: true,
          reconstruction_available: true,
          reconstruction_label: 'Local depth point-cloud reconstruction',
          reconstruction_note: 'Depth Anything V2 depth maps are unprojected into colored point clouds and exported as GLB.',
          note: '360 photo tour fallback, not 3D reconstruction.',
        },
      },
      {
        path: '/api/capture/spaces',
        body: {
          spaces: [
            {
              id: 'cap-1',
              title: 'Garden',
              photo_count: 2,
              photos: [],
              label: '360 photo tour fallback',
              note: 'tour',
              created_at: NOW,
              page_url: '/api/capture/spaces/cap-1/page',
            },
          ],
        },
      },
      {
        method: 'POST',
        path: '/api/capture/spaces/cap-1/reconstruct',
        status: 201,
        body: {
          space_id: 'cap-1',
          url: '/api/capture/spaces/cap-1/reconstruction',
          download_url: '/api/capture/spaces/cap-1/reconstruction?download=1',
          bytes: 8192,
          format: 'glb',
          point_count: 4096,
          view_count: 2,
          label: 'Local depth point-cloud reconstruction',
          note: 'Local heuristic 3D reconstruction: depth maps unprojected into colored point clouds.',
          created_at: NOW,
        },
      },
    ]);
    const { user } = renderWithProviders(<CaptureTourPanel />, { route: '/tools' });
    await screen.findByText(/Depth Anything V2 depth maps are unprojected/);
    await user.click(screen.getByRole('button', { name: 'Reconstruct 3D point cloud' }));
    expect(await screen.findByText(/4096 points - 2 view\(s\)/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Download GLB' })).toHaveAttribute(
      'href',
      '/api/capture/spaces/cap-1/reconstruction?download=1',
    );
  });

  it('creates a local 2.5D avatar clip from a portrait and shows the video', async () => {
    let clipBody: FormData | null = null;
    installFetchMock([
      {
        path: '/api/avatar-3d/info',
        body: {
          label: 'Local avatar 3D (portrait to static GLB)',
          local_only: true,
          worker_required: true,
          available: true,
          fallback_available: false,
          sculpt_available: false,
          rigged_avatar_available: true,
          static_glb_available: false,
          needs_local_sculpt_worker: true,
          needs_local_avatar3d_worker: false,
          worker: {},
          viewer: { available: true, rigged_animation: true, rigged_animation_kind: '2.5d-heuristic' },
          viewer_note: 'Static GLB + local 2.5D animated MP4 clips (heuristic).',
          rigged_note: 'Local 2.5D avatar animation heuristic: portrait head sway and periodic blinks; not a rigged 3D mesh animation.',
          create_message: '3D avatar model generation needs local TripoSR sculpt worker; no fake 3D model was produced.',
          note: 'Local avatar-3d worker advertises the 2.5D avatar animation heuristic.',
        },
      },
      { path: '/api/avatar-3d/models', body: { models: [] } },
      {
        method: 'POST',
        path: '/api/avatar-3d/clips',
        status: 201,
        body: (request: RecordedRequest) => {
          clipBody = request.body as FormData;
          return {
            id: 'avc-1',
            filename: 'avc-1.mp4',
            prompt: 'gentle nod',
            bytes: 4096,
            format: 'mp4',
            video_url: '/api/avatar-3d/clips/avc-1',
            download_url: '/api/avatar-3d/clips/avc-1?download=1',
            label: 'Local 2.5D avatar animation (landmark warp heuristic)',
            note: 'Local 2.5D avatar animation heuristic; not a rigged 3D mesh animation.',
            created_at: NOW,
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<Avatar3DPanel />, { route: '/tools' });
    await screen.findAllByText(/2.5D avatar animation heuristic/);
    await user.upload(
      screen.getByLabelText('Portrait for 2.5D avatar clip'),
      new File(['fake-png'], 'portrait.png', { type: 'image/png' }),
    );
    await user.type(screen.getByLabelText('2.5D clip prompt'), 'gentle nod');
    await user.click(screen.getByRole('button', { name: 'Create 2.5D avatar clip' }));
    const result = await screen.findByLabelText('Avatar 3D clip result');
    expect((clipBody!.get('image') as File).name).toBe('portrait.png');
    expect(clipBody!.get('prompt')).toBe('gentle nod');
    expect(within(result).getByLabelText('2.5D animated avatar clip')).toHaveAttribute(
      'src',
      '/api/avatar-3d/clips/avc-1',
    );
    expect(within(result).getByRole('link', { name: 'Download clip MP4' })).toHaveAttribute(
      'href',
      '/api/avatar-3d/clips/avc-1?download=1',
    );
  });
});
