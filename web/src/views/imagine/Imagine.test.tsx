import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { ImagineStudio } from './ImagineStudio';

const NOW = '2026-01-15T10:00:00Z';

const catalog = {
  styles: [
    { id: 'portrait', title: 'Portrait' },
    { id: 'neon', title: 'Neon' },
    { id: 'watercolor', title: 'Watercolor' },
  ],
  aspects: [
    { id: '1:1', width: 768, height: 768 },
    { id: '16:9', width: 1024, height: 576 },
  ],
  label: 'AI-generated',
  local_only: true,
  worker: {
    worker_configured: false,
    worker_local: false,
    worker_image_available: false,
    worker_model: '',
    worker_error: null,
  },
  note: 'Imagine runs only on this machine: a local diffusers worker when available, otherwise the built-in local renderer.',
};

const createdImage = {
  id: 'img-1',
  prompt: 'My persona on a neon rooftop',
  style: 'neon',
  style_title: 'Neon',
  aspect: '16:9',
  width: 1024,
  height: 576,
  generator: 'local-demo',
  model: 'local-demo',
  label: 'AI-generated',
  note: 'Local demo artwork; enable the GPU image model for full diffusion generation.',
  persona_id: '',
  reference_used: true,
  created_at: NOW,
  image_url: '/api/imagine/images/img-1',
};

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
  vi.restoreAllMocks();
});

describe('Imagine', () => {
  it('generates a picture locally with a reference photo and shows the AI label', async () => {
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/imagine/styles', body: catalog },
      { path: '/api/imagine/images', body: { images: [] } },
      {
        method: 'POST',
        path: '/api/imagine/images',
        status: 201,
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return createdImage;
        },
      },
    ]);
    const { user } = renderWithProviders(<ImagineStudio />, { route: '/imagine' });
    expect(
      await screen.findByRole('heading', { name: 'Picture your character anywhere.' }),
    ).toBeInTheDocument();
    expect(await screen.findByText(/runs only on this machine/i)).toBeInTheDocument();

    await user.type(
      screen.getByLabelText('What should the picture show?'),
      'My persona on a neon rooftop',
    );
    await user.selectOptions(screen.getByLabelText('Style'), 'neon');
    await user.selectOptions(screen.getByLabelText('Aspect'), '16:9');
    const file = new File(['fake-png'], 'me.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Or upload a reference photo (optional)'), file);
    expect(screen.getByText('me.png')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Generate picture' }));

    expect(
      await screen.findByRole('img', { name: 'AI-generated picture: My persona on a neon rooftop' }),
    ).toHaveAttribute('src', '/api/imagine/images/img-1');
    const result = within(screen.getByRole('region', { name: 'Imagine result' }));
    expect(result.getByText('AI-generated')).toBeInTheDocument();
    expect(result.getByText('Neon')).toBeInTheDocument();
    expect(result.getByText('With reference photo')).toBeInTheDocument();
    expect(result.getByText('Local demo renderer')).toBeInTheDocument();
    expect(
      result.getByText('Local demo artwork; enable the GPU image model for full diffusion generation.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Open picture: My persona on a neon rooftop' }),
    ).toBeInTheDocument();

    expect(submitted).not.toBeNull();
    expect(submitted!.get('prompt')).toBe('My persona on a neon rooftop');
    expect(submitted!.get('style')).toBe('neon');
    expect(submitted!.get('aspect')).toBe('16:9');
    expect((submitted!.get('reference') as File).name).toBe('me.png');

    await waitFor(() =>
      expect(screen.getByLabelText('What should the picture show?')).toHaveValue(''),
    );
  });

  it('enhances a saved picture into a new gallery entry', async () => {
    const enhanced = {
      ...createdImage,
      id: 'img-enhanced-1',
      prompt: 'Enhanced: My persona on a neon rooftop',
      width: 2048,
      height: 1152,
      note: 'Upscaled 2x locally.',
      image_url: '/api/imagine/images/img-enhanced-1',
    };
    fetchMock = installFetchMock([
      { path: '/api/imagine/styles', body: catalog },
      { path: '/api/imagine/images', body: { images: [createdImage] } },
      {
        method: 'POST',
        path: '/api/imagine/images/img-1/enhance',
        status: 201,
        body: enhanced,
      },
    ]);
    const { user } = renderWithProviders(<ImagineStudio />, { route: '/imagine' });
    expect(
      await screen.findByRole('img', { name: 'AI-generated picture: My persona on a neon rooftop' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Enhance' }));

    expect(
      await screen.findByRole('img', {
        name: 'AI-generated picture: Enhanced: My persona on a neon rooftop',
      }),
    ).toHaveAttribute('src', '/api/imagine/images/img-enhanced-1');
    expect(
      fetchMock.calls.some(
        (call) =>
          call.method === 'POST' &&
          call.url === '/api/imagine/images/img-1/enhance?mode=upscale2',
      ),
    ).toBe(true);
  });

  it('lets the user switch between saved pictures and delete one', async () => {
    const second = {
      ...createdImage,
      id: 'img-2',
      prompt: 'A quiet watercolor forest',
      style: 'watercolor',
      style_title: 'Watercolor',
      aspect: '1:1',
      width: 768,
      height: 768,
      reference_used: false,
      image_url: '/api/imagine/images/img-2',
    };
    fetchMock = installFetchMock([
      { path: '/api/imagine/styles', body: catalog },
      { path: '/api/imagine/images', body: { images: [createdImage, second] } },
      { method: 'DELETE', path: '/api/imagine/images/img-1', status: 204 },
    ]);
    const { user } = renderWithProviders(<ImagineStudio />, { route: '/imagine' });

    expect(
      await screen.findByRole('img', { name: 'AI-generated picture: My persona on a neon rooftop' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open picture: A quiet watercolor forest' }));
    expect(
      await screen.findByRole('img', { name: 'AI-generated picture: A quiet watercolor forest' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open picture: My persona on a neon rooftop' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    expect(
      await screen.findByRole('img', { name: 'AI-generated picture: A quiet watercolor forest' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Open picture: My persona on a neon rooftop' }),
    ).not.toBeInTheDocument();
    expect(fetchMock.calls.some((call) => call.method === 'DELETE')).toBe(true);
  });
});


describe('Imagine edit mode', () => {
  it('shows an honest disabled edit state without a worker and edits when the local worker is available', async () => {
    fetchMock = installFetchMock([
      { path: '/api/imagine/styles', body: { ...catalog, edit_available: false } },
      { path: '/api/imagine/images', body: { images: [] } },
    ]);
    const first = renderWithProviders(<ImagineStudio />, { route: '/imagine' });
    await screen.findByRole('heading', { name: 'Picture your character anywhere.' });
    await first.user.click(screen.getByRole('tab', { name: 'Edit' }));
    expect(await screen.findByText(/needs the local image worker/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit picture' })).toBeDisabled();
    first.unmount();

    fetchMock.restore();
    const movedCatalog = { ...catalog, edit_available: true, edit_note: 'Image editing runs only with the local image worker on this machine.' };
    const editedImage = {
      ...createdImage,
      id: 'img-edit-1',
      mode: 'edit',
      prompt: 'Make the coat red',
      style: 'edit',
      style_title: 'Edit',
      aspect: 'original',
      generator: 'worker-model',
      model: 'fake-diffusers',
      note: 'Edited locally by the worker image model.',
      image_url: '/api/imagine/images/img-edit-1',
    };
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/imagine/styles', body: movedCatalog },
      { path: '/api/imagine/images', body: { images: [] } },
      {
        method: 'POST',
        path: '/api/imagine/images/edit',
        status: 201,
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return editedImage;
        },
      },
    ]);
    const { user } = renderWithProviders(<ImagineStudio />, { route: '/imagine' });
    await screen.findByRole('heading', { name: 'Picture your character anywhere.' });
    await user.click(screen.getByRole('tab', { name: 'Edit' }));
    const file = new File(['fake-png'], 'source.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Source photo to edit'), file);
    expect(screen.getByText('source.png')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Edit instruction'), 'Make the coat red');
    await user.selectOptions(screen.getByLabelText('Edit strength'), '0.8');
    await user.click(screen.getByRole('button', { name: 'Edit picture' }));

    expect(
      await screen.findByRole('img', { name: 'AI-generated picture: Make the coat red' }),
    ).toHaveAttribute('src', '/api/imagine/images/img-edit-1');
    const result = within(screen.getByRole('region', { name: 'Imagine result' }));
    expect(result.getByText('Edit')).toBeInTheDocument();
    expect(result.getByText('Local image model')).toBeInTheDocument();
    expect(submitted).not.toBeNull();
    expect(submitted!.get('instruction')).toBe('Make the coat red');
    expect(submitted!.get('strength')).toBe('0.8');
    expect((submitted!.get('image') as File).name).toBe('source.png');
  });
});
