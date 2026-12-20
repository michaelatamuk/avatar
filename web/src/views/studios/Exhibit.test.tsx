import { afterEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { ExhibitStudio } from './ExhibitStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const object = {
  id: 'exo-1',
  order: 1,
  title: 'Paper lantern',
  caption: '',
  facts: 'Lanterns were folded from rice paper.',
  source: 'Village archive, box 2',
  approved: false,
  image_url: '/api/exhibit/projects/exh-1/objects/exo-1/image',
  width: 80,
  height: 60,
  narration_ready: false,
  narration_url: '',
  narration_bytes: 0,
  narration_rendered_at: '',
  narration_language: 'en',
  narration_voice_id: 'default',
  narration_note: '',
  label: 'Synthetic narration',
  note: 'Uploaded photo kept locally. Facts and sources are shown only after curator approval.',
};

const project = {
  id: 'exh-1',
  title: 'Lantern Hall',
  intro: 'A small village exhibit.',
  guide_name: 'Mara',
  objects: [object],
  label: 'Curator-approved exhibit',
  note: 'Exhibit Studio keeps uploaded photos and curator notes on this machine.',
  created_at: NOW,
  updated_at: NOW,
  page_url: '/api/exhibit/projects/exh-1/page',
  export_url: '/api/exhibit/projects/exh-1/export?format=html',
};

describe('Exhibit Studio', () => {
  it('approves an object, synthesizes narration and links the published page', async () => {
    let addForm: FormData | null = null;
    let updateBody: Record<string, unknown> | null = null;
    const approved = { ...object, approved: true };
    const narrated = {
      ...approved,
      narration_ready: true,
      narration_url: '/api/exhibit/projects/exh-1/objects/exo-1/narration',
      narration_note: 'Synthetic narration generated locally with TTS.',
    };
    const emptyProject = { ...project, objects: [] };
    let exhibitBody: Record<string, unknown> | null = null;
    fetchMock = installFetchMock([
      {
        method: 'PUT',
        path: '/api/exhibit/projects/exh-1',
        body: (request: RecordedRequest) => {
          exhibitBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...project,
            title: 'Lantern Hall Evening',
            intro: 'An evening exhibit.',
            guide_name: 'Night guide',
          };
        },
      },
      { path: '/api/exhibit/projects', body: { projects: [emptyProject] } },
      {
        method: 'POST',
        path: '/api/exhibit/projects/exh-1/objects',
        status: 201,
        body: (request: RecordedRequest) => {
          addForm = request.body as FormData;
          return object;
        },
      },
      {
        method: 'PUT',
        path: '/api/exhibit/projects/exh-1/objects/exo-1',
        body: (request: RecordedRequest) => {
          updateBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return updateBody.approved ? approved : object;
        },
      },
      {
        method: 'POST',
        path: '/api/exhibit/projects/exh-1/objects/exo-1/narration',
        body: narrated,
      },
    ]);
    const { user } = renderWithProviders(<ExhibitStudio />, {
      route: '/studios/exhibit',
    });
    await screen.findByRole('heading', { name: 'Build a small curator-approved exhibit' });
    await screen.findByRole('heading', { name: 'Lantern Hall' });

    const file = new File(['fake-png'], 'lantern.png', { type: 'image/png' });
    const addRegion = screen.getByRole('region', { name: 'Add exhibit object' });
    await user.upload(within(addRegion).getByLabelText('Object photo'), file);
    await user.type(within(addRegion).getByLabelText('Object title'), 'Paper lantern');
    await user.type(within(addRegion).getByLabelText('Caption (optional)'), 'Held in the window');
    await user.type(
      within(addRegion).getByLabelText('Curator facts'),
      'Lanterns were folded from rice paper.',
    );
    await user.type(within(addRegion).getByLabelText('Source'), 'Village archive, box 2');
    await user.click(within(addRegion).getByRole('button', { name: 'Add object' }));

    const shelf = await screen.findByRole('region', { name: 'Exhibit objects' });
    expect(await within(shelf).findByDisplayValue('Paper lantern')).toBeInTheDocument();
    expect(addForm).not.toBeNull();
    expect(addForm!.get('title')).toBe('Paper lantern');
    expect(addForm!.get('caption')).toBe('Held in the window');
    expect((addForm!.get('image') as File).name).toBe('lantern.png');
    expect(
      within(shelf).getByRole('link', { name: 'Download exhibit HTML' }),
    ).toHaveAttribute('href', '/api/exhibit/projects/exh-1/export?format=html');
    expect(
      within(shelf).getByRole('link', { name: 'Download exhibit JSON' }),
    ).toHaveAttribute('href', '/api/exhibit/projects/exh-1/export?format=json');
    expect(
      within(shelf).getByRole('link', { name: 'Download objects CSV' }),
    ).toHaveAttribute('href', '/api/exhibit/projects/exh-1/export?format=csv');
    expect(
      within(shelf).getByRole('link', { name: 'Download label sheet PDF' }),
    ).toHaveAttribute('href', '/api/exhibit/projects/exh-1/export?format=pdf');
    expect(within(shelf).getByRole('link', { name: 'Open published page' })).toHaveAttribute(
      'href',
      '/api/exhibit/projects/exh-1/page',
    );

    const card = shelf.querySelector('[data-object="exo-1"]') as HTMLElement;
    await user.click(within(card).getByRole('button', { name: 'Approve for page' }));
    expect(await within(card).findByText('Approved')).toBeInTheDocument();
    expect(updateBody).toMatchObject({
      title: 'Paper lantern',
      caption: '',
      facts: 'Lanterns were folded from rice paper.',
      source: 'Village archive, box 2',
      approved: true,
    });

    await user.click(within(card).getByRole('button', { name: 'Generate narration' }));
    const audio = await within(card).findByLabelText('Narration: Paper lantern');
    expect(audio).toHaveAttribute('src', '/api/exhibit/projects/exh-1/objects/exo-1/narration');
    expect(within(card).getByRole('link', { name: 'Download narration WAV' })).toHaveAttribute(
      'href',
      '/api/exhibit/projects/exh-1/objects/exo-1/narration',
    );
    expect(within(card).getByText(/Synthetic narration generated locally/)).toBeInTheDocument();

    await user.click(within(shelf).getByRole('button', { name: 'Edit exhibit' }));
    expect(within(shelf).getByLabelText('Exhibit title')).toHaveValue('Lantern Hall');
    expect(within(shelf).getByLabelText('Guide name')).toHaveValue('Mara');
    await user.clear(within(shelf).getByLabelText('Exhibit title'));
    await user.type(within(shelf).getByLabelText('Exhibit title'), 'Lantern Hall Evening');
    await user.clear(within(shelf).getByLabelText('Short intro'));
    await user.type(within(shelf).getByLabelText('Short intro'), 'An evening exhibit.');
    await user.clear(within(shelf).getByLabelText('Guide name'));
    await user.type(within(shelf).getByLabelText('Guide name'), 'Night guide');
    await user.click(within(shelf).getByRole('button', { name: 'Save exhibit' }));
    expect(
      await within(shelf).findByRole('heading', { name: 'Lantern Hall Evening' }),
    ).toBeInTheDocument();
    expect(exhibitBody).toEqual({
      title: 'Lantern Hall Evening',
      intro: 'An evening exhibit.',
      guide_name: 'Night guide',
    });

    const objectFilter = within(shelf).getByLabelText('Filter objects');
    await user.type(objectFilter, 'no such object');
    expect(within(shelf).getByText('No objects match this filter.')).toBeInTheDocument();
    await user.clear(objectFilter);
    await user.type(objectFilter, 'rice paper');
    expect(within(shelf).getByDisplayValue('Paper lantern')).toBeInTheDocument();
  });

  it('makes a local 3D preview and a GLB model from an object card', async () => {
    const previewed = {
      ...object,
      sculpt_ready: true,
      sculpt_preview_url: '/api/exhibit/projects/exh-1/objects/exo-1/sculpt/preview',
      sculpt_glb_url: '/api/exhibit/projects/exh-1/objects/exo-1/sculpt/model.glb',
      sculpt_generator: 'pillow-turntable',
      sculpt_label: 'Local 2.5D turntable preview',
      sculpt_note: 'Turntable preview made locally with Pillow.',
    };
    const modeled = {
      ...previewed,
      sculpt_generator: 'triposr-worker',
      sculpt_label: 'Local 3D model',
      sculpt_note: 'GLB made locally with the TripoSR worker.',
    };
    fetchMock = installFetchMock([
      { path: '/api/exhibit/projects', body: { projects: [project] } },
      {
        method: 'POST',
        path: '/api/exhibit/projects/exh-1/objects/exo-1/sculpt',
        body: (request: RecordedRequest) =>
          request.url.includes('mode=model') ? modeled : previewed,
      },
    ]);
    const { user } = renderWithProviders(<ExhibitStudio />, {
      route: '/studios/exhibit',
    });
    const shelf = await screen.findByRole('region', { name: 'Exhibit objects' });
    const card = (await within(shelf).findByDisplayValue('Paper lantern')).closest(
      'article',
    ) as HTMLElement;

    await user.click(within(card).getByRole('button', { name: 'Make 3D preview' }));
    const preview = await within(card).findByAltText('3D preview');
    expect(preview).toHaveAttribute(
      'src',
      '/api/exhibit/projects/exh-1/objects/exo-1/sculpt/preview',
    );
    expect(within(card).getByText('Local 2.5D turntable preview')).toBeInTheDocument();
    expect(
      within(card).getByText('Turntable preview made locally with Pillow.'),
    ).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Download GLB' })).toHaveAttribute(
      'href',
      '/api/exhibit/projects/exh-1/objects/exo-1/sculpt/model.glb',
    );

    await user.selectOptions(within(card).getByLabelText('3D preview mode'), 'model');
    await user.click(within(card).getByRole('button', { name: 'Make 3D model (GLB)' }));
    expect(await within(card).findByText('GLB made locally with the TripoSR worker.')).toBeInTheDocument();
    expect(
      fetchMock.calls.some(
        (call) =>
          call.method === 'POST' &&
          call.url === '/api/exhibit/projects/exh-1/objects/exo-1/sculpt?mode=model',
      ),
    ).toBe(true);
  });
});
