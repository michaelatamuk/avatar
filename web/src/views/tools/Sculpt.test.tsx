import { afterEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { SculptTool } from './SculptTool';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const info = {
  modes: [
    {
      id: 'turntable',
      title: '2.5D turntable preview',
      description: 'Animated card-flip turntable GIF made locally with Pillow.',
    },
    {
      id: 'model',
      title: '3D model (GLB)',
      description: 'Real 3D mesh from the local TripoSR worker; disabled offline.',
    },
  ],
  label: 'Local demo 2.5D',
  local_only: true,
  worker: {
    worker_configured: false,
    worker_local: false,
    worker_sculpt_available: false,
    worker_model: '',
    worker_error: null,
  },
  model_available: false,
  note: 'Sculpt runs only on this machine: the built-in Pillow renderer makes a 2.5D turntable GIF (not a 3D mesh).',
};

const record = {
  id: 'scl-1',
  mode: 'turntable',
  mode_title: '2.5D turntable preview',
  format: 'gif',
  media_type: 'image/gif',
  filename: 'scl-1.gif',
  bytes: 48000,
  width: 360,
  height: 360,
  frames: 16,
  generator: 'local-demo',
  model: 'local-demo',
  label: 'Local demo 2.5D',
  note: 'Built-in 2.5D turntable preview (Pillow card-flip); it is an animated impression of the photo, not a real 3D mesh.',
  created_at: NOW,
  download_url: '/api/sculpt/models/scl-1/file',
  original_url: '/api/sculpt/models/scl-1/original',
};

describe('Sculpt tool', () => {
  it('makes a local 2.5D turntable GIF and keeps GLB mode honestly disabled offline', async () => {
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/sculpt/info', body: info },
      { path: '/api/sculpt/models', body: { models: [] } },
      {
        method: 'POST',
        path: '/api/sculpt/models',
        status: 201,
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return record;
        },
      },
    ]);
    const { user } = renderWithProviders(<SculptTool />, { route: '/sculpt' });
    await screen.findByRole('heading', { name: 'Turn a photo into a turntable preview' });
    await screen.findByText(/Built-in Pillow renderer/);

    const modelRadio = screen.getByRole('radio', { name: /3D model \(GLB\)/ });
    expect(modelRadio).toBeDisabled();
    expect(within(modelRadio).getByText(/needs local worker/)).toBeInTheDocument();

    const file = new File(['fake-png'], 'portrait.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Photo'), file);
    await user.click(screen.getByRole('button', { name: 'Make turntable GIF' }));

    const result = await screen.findByRole('region', { name: 'Sculpt result' });
    const preview = await within(result).findByRole('img', {
      name: '2.5D turntable preview: 2.5D turntable preview',
    });
    expect(preview).toHaveAttribute('src', '/api/sculpt/models/scl-1/file');
    expect(within(result).getByText('Local demo 2.5D')).toBeInTheDocument();
    expect(within(result).getByText(/GIF · 16 frames/)).toBeInTheDocument();
    expect(within(result).getByText(/not a real 3D mesh/)).toBeInTheDocument();
    expect(within(result).getByRole('button', { name: 'Download GIF' })).toBeInTheDocument();
    expect(submitted).not.toBeNull();
    expect(submitted!.get('mode')).toBe('turntable');
    expect((submitted!.get('image') as File).name).toBe('portrait.png');
  });
});
