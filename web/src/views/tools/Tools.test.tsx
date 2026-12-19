import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { EnhanceTool } from './EnhanceTool';
import { CutoutTool } from './CutoutTool';

const NOW = '2026-01-15T10:00:00Z';

const enhanceCatalog = {
  modes: [
    { id: 'upscale2', title: 'Upscale ×2', description: 'Double the resolution with crisp edges.' },
    {
      id: 'upscale4',
      title: 'Upscale ×4',
      description: 'Quadruple the resolution for print or large screens.',
    },
    { id: 'restore', title: 'Sharpen & restore', description: 'Soften noise, improve contrast and sharpen details.' },
  ],
  label: 'AI-assisted edit',
  local_only: true,
  worker: {
    worker_configured: false,
    worker_local: false,
    worker_enhance_available: false,
    worker_model: '',
    worker_error: null,
  },
  note: 'Enhance runs only on this machine: a local image worker when available, otherwise built-in Pillow upscaling and sharpening.',
};

const enhanced = {
  id: 'enh-1',
  mode: 'upscale4',
  mode_title: 'Upscale ×4',
  original_width: 40,
  original_height: 30,
  width: 160,
  height: 120,
  generator: 'local-demo',
  model: 'local-demo',
  label: 'Local edit',
  note: 'Basic local enhance (Lanczos resampling and sharpening); enable the local worker for neural upscaling and face restoration.',
  created_at: NOW,
  image_url: '/api/enhance/images/enh-1',
  original_url: '/api/enhance/images/enh-1/original',
};

const cutoutInfo = {
  modes: [{ id: 'remove', title: 'Remove background', description: 'Make the background transparent.' }],
  label: 'AI-assisted edit',
  local_only: true,
  worker: {
    worker_configured: false,
    worker_local: false,
    worker_cutout_available: false,
    worker_model: '',
    worker_error: null,
  },
  note: 'Cutout runs only on this machine: a local segmentation worker when available, otherwise a built-in Pillow cutout for uniform backgrounds.',
};

const cutoutImage = {
  id: 'cut-1',
  mode: 'remove',
  mode_title: 'Remove background',
  original_width: 40,
  original_height: 40,
  width: 40,
  height: 40,
  generator: 'local-demo',
  model: 'local-demo',
  label: 'Local edit',
  note: 'Local demo cutout removes uniform backgrounds; enable the local cutout worker (rembg / SAM 2) for photos with complex backgrounds.',
  created_at: NOW,
  image_url: '/api/cutout/images/cut-1',
  original_url: '/api/cutout/images/cut-1/original',
};

let fetchMock: FetchMock | null = null;

beforeEach(() => {
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:tool'),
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

describe('Enhance tool', () => {
  it('enhances an uploaded photo locally with before/after and delete', async () => {
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/enhance/presets', body: enhanceCatalog },
      { path: '/api/enhance/images', body: { images: [] } },
      {
        method: 'POST',
        path: '/api/enhance/images',
        status: 201,
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return enhanced;
        },
      },
      { method: 'DELETE', path: '/api/enhance/images/enh-1', status: 204 },
    ]);
    const { user } = renderWithProviders(<EnhanceTool />, { route: '/enhance' });
    expect(
      await screen.findByRole('heading', { name: 'Make old or small photos sharper.' }),
    ).toBeInTheDocument();
    await screen.findByText(/runs only on this machine/i);

    const file = new File(['fake-png'], 'old-photo.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Photo to enhance'), file);
    await user.selectOptions(screen.getByLabelText('Mode'), 'upscale4');
    expect(
      screen.getByText('Quadruple the resolution for print or large screens.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Enhance photo' }));

    const after = await screen.findByRole('img', { name: 'Enhanced photo: 160×120' });
    expect(after).toHaveAttribute('src', '/api/enhance/images/enh-1');
    expect(screen.getByRole('img', { name: 'Original photo: 40×30' })).toHaveAttribute(
      'src',
      '/api/enhance/images/enh-1/original',
    );
    const result = within(screen.getByRole('region', { name: 'Enhance result' }));
    expect(result.getByText('Upscale ×4')).toBeInTheDocument();
    expect(result.getByText('Local Pillow')).toBeInTheDocument();
    expect(result.getByText('Local edit')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open enhanced photo: Upscale ×4/ })).toBeInTheDocument();

    expect(submitted).not.toBeNull();
    expect(submitted!.get('mode')).toBe('upscale4');
    expect((submitted!.get('image') as File).name).toBe('old-photo.png');

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(
      await screen.findByText(/No enhanced photo yet/),
    ).toBeInTheDocument();
    expect(fetchMock.calls.some((call) => call.method === 'DELETE')).toBe(true);
  });
});

describe('Cutout tool', () => {
  it('removes a plain background locally and lists the result', async () => {
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/cutout/info', body: cutoutInfo },
      { path: '/api/cutout/images', body: { images: [] } },
      {
        method: 'POST',
        path: '/api/cutout/images',
        status: 201,
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return cutoutImage;
        },
      },
    ]);
    const { user } = renderWithProviders(<CutoutTool />, { route: '/cutout' });
    expect(
      await screen.findByRole('heading', { name: 'Cut out a person or object.' }),
    ).toBeInTheDocument();
    await screen.findByText(/runs only on this machine/i);

    const file = new File(['fake-png'], 'portrait.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Photo for cutout'), file);
    await user.click(screen.getByRole('button', { name: 'Remove background' }));

    const after = await screen.findByRole('img', {
      name: 'Cutout with transparent background: 40×40',
    });
    expect(after).toHaveAttribute('src', '/api/cutout/images/cut-1');
    const result = within(screen.getByRole('region', { name: 'Cutout result' }));
    expect(result.getByText('Remove background')).toBeInTheDocument();
    expect(result.getByText('Local Pillow')).toBeInTheDocument();
    expect(result.getByText('Local edit')).toBeInTheDocument();
    expect(result.getByText(/Local demo cutout removes uniform backgrounds/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open cutout: 40×40' })).toBeInTheDocument();

    expect(submitted).not.toBeNull();
    expect((submitted!.get('image') as File).name).toBe('portrait.png');
  });
});
