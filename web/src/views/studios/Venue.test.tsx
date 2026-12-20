import { afterEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { VenueStudio } from './VenueStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const spot = {
  id: 'vsp-1',
  order: 1,
  title: 'Entrance',
  caption: 'Paper lanterns hang above the doorway.',
  prompt: 'Wide view of a gallery entrance with paper lanterns',
  image_id: '',
  image_url: '',
  image_generator: '',
  narration_ready: false,
  narration_url: '',
  narration_bytes: 0,
  narration_duration_seconds: 0,
  narration_note: '',
  narration_label: 'Synthetic narration',
};

const project = {
  id: 'ven-1',
  title: 'Lantern Hall',
  place: 'Ground floor gallery',
  intro: 'A short guided walkthrough.',
  access_note: 'Step-free entrance on the east side.',
  style: 'cinematic',
  spots: [spot],
  label: 'Local venue walkthrough',
  note: 'Local-only venue walkthrough: true 360 capture and a VR viewer are not applied yet.',
  created_at: NOW,
  updated_at: NOW,
  page_url: '/api/venue/projects/ven-1/page',
  export_url: '/api/venue/projects/ven-1/export?format=html',
};

describe('Venue Studio', () => {
  it('adds a spot, generates local art and links the accessible walkthrough', async () => {
    let spotBody: Record<string, unknown> | null = null;
    let projectBody: Record<string, unknown> | null = null;
    let spotEditBody: Record<string, unknown> | null = null;
    const generated = {
      ...spot,
      image_id: 'img-v-1',
      image_url: '/api/imagine/images/img-v-1',
      image_generator: 'local-demo',
    };
    const narrated = {
      ...spot,
      narration_ready: true,
      narration_url: '/api/venue/projects/ven-1/spots/vsp-1/narration',
      narration_bytes: 32000,
      narration_duration_seconds: 2,
      narration_note: "Synthetic narration generated locally with TTS from this spot's caption.",
      narration_label: 'Synthetic narration',
    };
    fetchMock = installFetchMock([
      { path: '/api/venue/projects', body: { projects: [] } },
      { method: 'POST', path: '/api/venue/projects', status: 201, body: project },
      {
        method: 'PUT',
        path: '/api/venue/projects/ven-1/spots/vsp-1',
        body: (request: RecordedRequest) => {
          spotEditBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...generated,
            title: 'East entrance',
            caption: 'Lanterns glow above the east door.',
            prompt: 'Wide shot of the east entrance with glowing lanterns',
            narration_ready: false,
            narration_url: '',
          };
        },
      },
      {
        method: 'PUT',
        path: '/api/venue/projects/ven-1',
        body: (request: RecordedRequest) => {
          projectBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...project,
            title: 'Lantern Hall Evening',
            place: 'East wing',
            intro: 'An evening route.',
            style: 'neon',
          };
        },
      },
      {
        method: 'POST',
        path: '/api/venue/projects/ven-1/spots',
        status: 201,
        body: (request: RecordedRequest) => {
          spotBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return spot;
        },
      },
      {
        method: 'POST',
        path: '/api/venue/projects/ven-1/spots/vsp-1/image',
        body: generated,
      },
      {
        method: 'POST',
        path: '/api/venue/projects/ven-1/spots/vsp-1/narration',
        body: narrated,
      },
    ]);
    const { user } = renderWithProviders(<VenueStudio />, { route: '/studios/venue' });
    await screen.findByRole('heading', { name: 'Build a guided venue walkthrough' });
    await user.type(screen.getByLabelText('Venue title'), 'Lantern Hall');
    await user.type(screen.getByLabelText('Place'), 'Ground floor gallery');
    await user.type(
      screen.getByLabelText(/Access note/),
      'Step-free entrance on the east side.',
    );
    await user.click(screen.getByRole('button', { name: 'Create venue' }));

    const board = await screen.findByRole('region', { name: 'Venue spots' });
    expect(within(board).getByRole('link', { name: 'Download walkthrough HTML' })).toHaveAttribute(
      'href',
      '/api/venue/projects/ven-1/export?format=html',
    );
    expect(within(board).getByRole('link', { name: 'Download guide PDF' })).toHaveAttribute(
      'href',
      '/api/venue/projects/ven-1/export?format=pdf',
    );
    expect(within(board).getByRole('link', { name: 'Download guide JSON' })).toHaveAttribute(
      'href',
      '/api/venue/projects/ven-1/export?format=json',
    );
    expect(within(board).getByRole('link', { name: 'Download spots CSV' })).toHaveAttribute(
      'href',
      '/api/venue/projects/ven-1/export?format=csv',
    );
    expect(within(board).getByRole('link', { name: 'Open walkthrough page' })).toHaveAttribute(
      'href',
      '/api/venue/projects/ven-1/page',
    );

    const form = screen.getByRole('region', { name: 'Add venue spot' });
    await user.type(within(form).getByLabelText('Spot title'), 'Entrance');
    await user.type(
      within(form).getByLabelText('Caption'),
      'Paper lanterns hang above the doorway.',
    );
    await user.type(
      within(form).getByLabelText('Image prompt'),
      'Wide view of a gallery entrance with paper lanterns',
    );
    await user.click(within(form).getByRole('button', { name: 'Add spot' }));
    expect((await within(board).findAllByText('Entrance')).length).toBeGreaterThan(0);
    expect(spotBody).toMatchObject({
      title: 'Entrance',
      caption: 'Paper lanterns hang above the doorway.',
      prompt: 'Wide view of a gallery entrance with paper lanterns',
    });

    const card = board.querySelector('[data-spot="vsp-1"]') as HTMLElement;
    await user.click(within(card).getByRole('button', { name: 'Generate image' }));
    const image = await within(card).findByRole('img', { name: 'Spot image: Entrance' });
    expect(image).toHaveAttribute('src', '/api/imagine/images/img-v-1');
    expect(within(card).getByText('Local demo')).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'Generate narration' }));
    const audio = await within(card).findByLabelText('Narration: Entrance');
    expect(audio).toHaveAttribute('src', '/api/venue/projects/ven-1/spots/vsp-1/narration');
    expect(within(card).getByRole('link', { name: 'Download narration WAV' })).toHaveAttribute(
      'href',
      '/api/venue/projects/ven-1/spots/vsp-1/narration',
    );
    expect(within(card).getByText(/Synthetic narration \(local TTS\)/)).toBeInTheDocument();
    expect(within(card).getByText(/generated locally with TTS/)).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'Edit spot' }));
    expect(within(card).getByLabelText('Spot title')).toHaveValue('Entrance');
    expect(within(card).getByLabelText('Caption')).toHaveValue(
      'Paper lanterns hang above the doorway.',
    );
    expect(within(card).getByLabelText('Image prompt')).toHaveValue(
      'Wide view of a gallery entrance with paper lanterns',
    );
    await user.clear(within(card).getByLabelText('Spot title'));
    await user.type(within(card).getByLabelText('Spot title'), 'East entrance');
    await user.clear(within(card).getByLabelText('Caption'));
    await user.type(within(card).getByLabelText('Caption'), 'Lanterns glow above the east door.');
    await user.clear(within(card).getByLabelText('Image prompt'));
    await user.type(
      within(card).getByLabelText('Image prompt'),
      'Wide shot of the east entrance with glowing lanterns',
    );
    await user.click(within(card).getByRole('button', { name: 'Save spot' }));
    expect(await within(card).findByText('East entrance')).toBeInTheDocument();
    expect(within(card).getByText('Lanterns glow above the east door.')).toBeInTheDocument();
    expect(within(card).queryByLabelText('Narration: East entrance')).not.toBeInTheDocument();
    expect(spotEditBody).toEqual({
      title: 'East entrance',
      caption: 'Lanterns glow above the east door.',
      prompt: 'Wide shot of the east entrance with glowing lanterns',
    });

    await user.click(within(board).getByRole('button', { name: 'Edit venue' }));
    expect(within(board).getByLabelText('Venue title')).toHaveValue('Lantern Hall');
    expect(within(board).getByLabelText('Place')).toHaveValue('Ground floor gallery');
    expect(within(board).getByLabelText('Short intro')).toHaveValue('A short guided walkthrough.');
    expect(within(board).getByLabelText(/Access note/)).toHaveValue(
      'Step-free entrance on the east side.',
    );
    await user.clear(within(board).getByLabelText('Venue title'));
    await user.type(within(board).getByLabelText('Venue title'), 'Lantern Hall Evening');
    await user.clear(within(board).getByLabelText('Place'));
    await user.type(within(board).getByLabelText('Place'), 'East wing');
    await user.clear(within(board).getByLabelText('Short intro'));
    await user.type(within(board).getByLabelText('Short intro'), 'An evening route.');
    await user.selectOptions(within(board).getByLabelText('Image style'), 'neon');
    await user.click(within(board).getByRole('button', { name: 'Save venue' }));
    expect(
      await within(board).findByRole('heading', { name: 'Lantern Hall Evening' }),
    ).toBeInTheDocument();
    expect(projectBody).toEqual({
      title: 'Lantern Hall Evening',
      place: 'East wing',
      intro: 'An evening route.',
      access_note: 'Step-free entrance on the east side.',
      style: 'neon',
    });

    const spotFilter = within(board).getByLabelText('Filter spots');
    await user.type(spotFilter, 'no such spot');
    expect(within(board).getByText('No spots match this filter.')).toBeInTheDocument();
    await user.clear(spotFilter);
    await user.type(spotFilter, 'lanterns');
    expect(within(board).getByText('Entrance')).toBeInTheDocument();
  });
});
