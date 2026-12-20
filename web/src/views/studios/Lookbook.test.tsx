import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { LookbookStudio } from './LookbookStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const look = {
  id: 'lbl-1',
  order: 1,
  title: 'Coat and scarf',
  caption: '',
  pieces: 'wool coat, cashmere scarf',
  prompt: 'Editorial photo of a wool coat on a foggy street',
  image_id: '',
  image_url: '',
  image_generator: '',
};

const project = {
  id: 'lb-1',
  title: 'Autumn Notes',
  season: 'FW 2026',
  intro: '',
  style: 'cinematic',
  looks: [look],
  label: 'Local lookbook',
  note: 'Local-only lookbook: garment try-on is not applied yet.',
  created_at: NOW,
  updated_at: NOW,
  page_url: '/api/lookbook/projects/lb-1/page',
  export_url: '/api/lookbook/projects/lb-1/export?format=html',
};

describe('Lookbook Studio', () => {
  it('adds a look, generates local art and links the lookbook export', async () => {
    let lookBody: Record<string, unknown> | null = null;
    let bookBody: Record<string, unknown> | null = null;
    let lookEditBody: Record<string, unknown> | null = null;
    const generated = {
      ...look,
      image_id: 'img-lb-1',
      image_url: '/api/imagine/images/img-lb-1',
      image_generator: 'local-demo',
    };
    fetchMock = installFetchMock([
      { path: '/api/lookbook/projects', body: { projects: [] } },
      { method: 'POST', path: '/api/lookbook/projects', status: 201, body: project },
      {
        method: 'PUT',
        path: '/api/lookbook/projects/lb-1',
        body: (request: RecordedRequest) => {
          bookBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...project,
            title: 'Autumn Lanterns',
            season: 'Autumn/Winter',
            intro: 'An evening capsule.',
            style: 'neon',
          };
        },
      },
      {
        method: 'PUT',
        path: '/api/lookbook/projects/lb-1/looks/lbl-1',
        body: (request: RecordedRequest) => {
          lookEditBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...look,
            title: 'Coat and hat',
            caption: 'Evening fit',
            pieces: 'wool coat, felt hat',
            prompt: 'Editorial photo of a coat and hat',
          };
        },
      },
      {
        method: 'POST',
        path: '/api/lookbook/projects/lb-1/looks',
        status: 201,
        body: (request: RecordedRequest) => {
          lookBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return look;
        },
      },
      {
        method: 'POST',
        path: '/api/lookbook/projects/lb-1/looks/lbl-1/image',
        body: generated,
      },
    ]);
    const { user } = renderWithProviders(<LookbookStudio />, { route: '/studios/lookbook' });
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    await screen.findByRole('heading', { name: 'Build an editorial lookbook' });
    await user.type(screen.getByLabelText('Collection title'), 'Autumn Notes');
    await user.type(screen.getByLabelText('Season'), 'FW 2026');
    await user.click(screen.getByRole('button', { name: 'Create lookbook' }));

    const board = await screen.findByRole('region', { name: 'Lookbook looks' });
    expect(within(board).getByRole('link', { name: 'Download lookbook HTML' })).toHaveAttribute(
      'href',
      '/api/lookbook/projects/lb-1/export?format=html',
    );
    expect(within(board).getByRole('link', { name: 'Download lookbook JSON' })).toHaveAttribute(
      'href',
      '/api/lookbook/projects/lb-1/export?format=json',
    );
    await user.click(within(board).getByRole('button', { name: 'Copy lookbook text' }));
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('Autumn Notes - lookbook'),
    );
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('Coat and scarf'),
    );
    expect(await within(board).findByRole('button', { name: 'Lookbook copied' })).toBeInTheDocument();
    const lookFilter = within(board).getByLabelText('Filter looks');
    await user.type(lookFilter, 'no such look');
    expect(within(board).getByText('No looks match this filter.')).toBeInTheDocument();
    await user.clear(lookFilter);
    await user.type(lookFilter, 'cashmere');
    expect(board.querySelector('[data-look="lbl-1"]')).not.toBeNull();
    await user.clear(lookFilter);
    expect(within(board).getByRole('link', { name: 'Download PDF lookbook' })).toHaveAttribute(
      'href',
      '/api/lookbook/projects/lb-1/export?format=pdf',
    );
    expect(within(board).getByRole('link', { name: 'Open lookbook page' })).toHaveAttribute(
      'href',
      '/api/lookbook/projects/lb-1/page',
    );

    const form = screen.getByRole('region', { name: 'Add look' });
    await user.type(within(form).getByLabelText('Look title'), 'Coat and scarf');
    await user.type(within(form).getByLabelText('Garments (pieces)'), 'wool coat, cashmere scarf');
    await user.type(
      within(form).getByLabelText('Illustration prompt'),
      'Editorial photo of a wool coat on a foggy street',
    );
    await user.click(within(form).getByRole('button', { name: 'Add look' }));
    expect((await within(board).findAllByText('Coat and scarf')).length).toBeGreaterThan(0);
    expect(lookBody).toMatchObject({
      title: 'Coat and scarf',
      pieces: 'wool coat, cashmere scarf',
      prompt: 'Editorial photo of a wool coat on a foggy street',
    });

    const card = board.querySelector('[data-look="lbl-1"]') as HTMLElement;
    await user.click(within(card).getByRole('button', { name: 'Generate image' }));
    const image = await within(card).findByRole('img', {
      name: 'Look illustration: Coat and scarf',
    });
    expect(image).toHaveAttribute('src', '/api/imagine/images/img-lb-1');
    expect(within(card).getByText('Local demo')).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'Edit look' }));
    expect(within(card).getByLabelText('Look title')).toHaveValue('Coat and scarf');
    expect(within(card).getByLabelText('Garments (pieces)')).toHaveValue(
      'wool coat, cashmere scarf',
    );
    await user.clear(within(card).getByLabelText('Look title'));
    await user.type(within(card).getByLabelText('Look title'), 'Coat and hat');
    await user.type(within(card).getByLabelText('Caption'), 'Evening fit');
    await user.clear(within(card).getByLabelText('Garments (pieces)'));
    await user.type(within(card).getByLabelText('Garments (pieces)'), 'wool coat, felt hat');
    const lookPrompt = within(card).getByLabelText('Illustration prompt');
    await user.clear(lookPrompt);
    await user.type(lookPrompt, 'Editorial photo of a coat and hat');
    await user.click(within(card).getByRole('button', { name: 'Save look' }));
    expect(await within(card).findByText('Coat and hat')).toBeInTheDocument();
    expect(within(card).getByText('Evening fit')).toBeInTheDocument();
    expect(within(card).getByText('wool coat, felt hat')).toBeInTheDocument();
    expect(lookEditBody).toEqual({
      title: 'Coat and hat',
      caption: 'Evening fit',
      pieces: 'wool coat, felt hat',
      prompt: 'Editorial photo of a coat and hat',
    });

    await user.click(within(board).getByRole('button', { name: 'Edit lookbook' }));
    expect(within(board).getByLabelText('Collection title')).toHaveValue('Autumn Notes');
    expect(within(board).getByLabelText('Season')).toHaveValue('FW 2026');
    expect(within(board).getByLabelText('Illustration style')).toHaveValue('cinematic');
    await user.clear(within(board).getByLabelText('Collection title'));
    await user.type(within(board).getByLabelText('Collection title'), 'Autumn Lanterns');
    await user.clear(within(board).getByLabelText('Season'));
    await user.type(within(board).getByLabelText('Season'), 'Autumn/Winter');
    await user.type(within(board).getByLabelText('Short intro'), 'An evening capsule.');
    await user.selectOptions(within(board).getByLabelText('Illustration style'), 'neon');
    await user.click(within(board).getByRole('button', { name: 'Save lookbook' }));
    expect(
      await within(board).findByRole('heading', { name: 'Autumn Lanterns' }),
    ).toBeInTheDocument();
    expect(bookBody).toEqual({
      title: 'Autumn Lanterns',
      season: 'Autumn/Winter',
      intro: 'An evening capsule.',
      style: 'neon',
    });
  });
});
