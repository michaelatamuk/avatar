import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { VisualNovelStudio } from './VisualNovelStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const scene = {
  id: 'vns-1',
  order: 1,
  title: 'The gate',
  speaker: 'Mara',
  text: 'The road is not safe tonight.',
  prompt: 'A foggy village gate at dawn',
  style: 'watercolor',
  image_id: '',
  image_url: '',
  image_generator: '',
};

const project = {
  id: 'vn-1',
  title: 'The Lantern Road',
  premise: 'A short illustrated journey.',
  style: 'watercolor',
  scenes: [scene],
  label: 'Illustrated story',
  note: 'Local-only visual novel.',
  created_at: NOW,
  updated_at: NOW,
  page_url: '/api/visual-novel/projects/vn-1/page',
  export_url: '/api/visual-novel/projects/vn-1/export?format=html',
};

describe('Visual Novel Studio', () => {
  it('writes a scene, generates local art and links the playable story', async () => {
    let sceneBody: Record<string, unknown> | null = null;
    let choicesBody: Record<string, unknown> | null = null;
    let detailsBody: Record<string, unknown> | null = null;
    const secondScene = {
      ...scene,
      id: 'vns-2',
      order: 2,
      title: 'The bell',
      speaker: '',
      text: 'A bell rang across the square.',
      prompt: 'A bell tower at dusk',
    };
    const generated = {
      ...scene,
      image_id: 'img-vn-1',
      image_url: '/api/imagine/images/img-vn-1',
      image_generator: 'worker-model',
    };
    fetchMock = installFetchMock([
      { path: '/api/visual-novel/projects', body: { projects: [] } },
      { method: 'POST', path: '/api/visual-novel/projects', status: 201, body: project },
      {
        method: 'POST',
        path: '/api/visual-novel/projects/vn-1/scenes',
        status: 201,
        body: (request: RecordedRequest) => {
          const parsed = JSON.parse(String(request.body)) as Record<string, unknown>;
          if (parsed.title === 'The bell') return secondScene;
          sceneBody = parsed;
          return scene;
        },
      },
      {
        method: 'POST',
        path: '/api/visual-novel/projects/vn-1/scenes/vns-1/image',
        body: generated,
      },
      {
        method: 'PUT',
        path: '/api/visual-novel/projects/vn-1/scenes/vns-1',
        body: (request: RecordedRequest) => {
          const parsed = JSON.parse(String(request.body)) as Record<string, unknown>;
          if (Array.isArray(parsed.choices)) {
            choicesBody = parsed;
            const choices = parsed.choices as { label: string; target_scene_id: string }[];
            return {
              ...generated,
              choices: choices.map((choice, index) => ({
                id: `vnc-${index + 1}`,
                ...choice,
              })),
            };
          }
          detailsBody = parsed;
          return {
            ...generated,
            choices: [{ id: 'vnc-1', label: 'Ring the bell', target_scene_id: 'vns-2' }],
            ...parsed,
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<VisualNovelStudio />, {
      route: '/studios/visual-novel',
    });
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    await screen.findByRole('heading', { name: 'Write an illustrated story' });
    await user.type(screen.getByLabelText('Story title'), 'The Lantern Road');
    await user.click(screen.getByRole('button', { name: 'Create story' }));

    const board = await screen.findByRole('region', { name: 'Story scenes' });
    expect(within(board).getByRole('link', { name: 'Download story HTML' })).toHaveAttribute(
      'href',
      '/api/visual-novel/projects/vn-1/export?format=html',
    );
    expect(within(board).getByRole('link', { name: 'Download story JSON' })).toHaveAttribute(
      'href',
      '/api/visual-novel/projects/vn-1/export?format=json',
    );
    await user.click(within(board).getByRole('button', { name: 'Copy story script' }));
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('The Lantern Road - story script'),
    );
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('1. The gate'),
    );
    expect(
      await within(board).findByRole('button', { name: 'Story script copied' }),
    ).toBeInTheDocument();
    const sceneFilter = within(board).getByLabelText('Filter scenes');
    await user.type(sceneFilter, 'no such scene');
    expect(within(board).getByText('No scenes match this filter.')).toBeInTheDocument();
    await user.clear(sceneFilter);
    await user.type(sceneFilter, 'gate');
    expect(board.querySelector('[data-scene="vns-1"]')).not.toBeNull();
    await user.clear(sceneFilter);
    expect(within(board).getByRole('link', { name: 'Download story PDF' })).toHaveAttribute(
      'href',
      '/api/visual-novel/projects/vn-1/export?format=pdf',
    );
    expect(within(board).getByRole('link', { name: 'Open playable story' })).toHaveAttribute(
      'href',
      '/api/visual-novel/projects/vn-1/page',
    );

    const form = screen.getByRole('region', { name: 'Add story scene' });
    await user.type(within(form).getByLabelText('Scene title'), 'The gate');
    await user.type(within(form).getByLabelText('Speaker'), 'Mara');
    await user.type(within(form).getByLabelText('Scene text'), 'The road is not safe tonight.');
    await user.type(within(form).getByLabelText('Illustration prompt'), 'A foggy village gate at dawn');
    await user.click(within(form).getByRole('button', { name: 'Add scene' }));
    expect((await within(board).findAllByText('The gate')).length).toBeGreaterThan(0);
    expect(sceneBody).toEqual({
      title: 'The gate',
      speaker: 'Mara',
      text: 'The road is not safe tonight.',
      prompt: 'A foggy village gate at dawn',
    });

    const card = board.querySelector('[data-scene="vns-1"]') as HTMLElement;
    await user.click(within(card).getByRole('button', { name: 'Generate image' }));
    const image = await within(card).findByRole('img', { name: 'Scene illustration: The gate' });
    expect(image).toHaveAttribute('src', '/api/imagine/images/img-vn-1');
    expect(within(card).getByText('Local image model')).toBeInTheDocument();

    await user.type(within(form).getByLabelText('Scene title'), 'The bell');
    await user.type(within(form).getByLabelText('Scene text'), 'A bell rang across the square.');
    await user.click(within(form).getByRole('button', { name: 'Add scene' }));
    expect((await within(board).findAllByText('The bell')).length).toBeGreaterThan(0);

    const choices = within(card).getByLabelText('Choices for The gate');
    await user.click(within(choices).getByRole('button', { name: 'Add choice' }));
    await user.type(within(choices).getByLabelText('Choice label'), 'Ring the bell');
    expect(within(choices).getByLabelText('Go to scene')).toHaveValue('vns-2');
    await user.click(within(choices).getByRole('button', { name: 'Save choices' }));
    expect(await within(choices).findByText('Choices saved.')).toBeInTheDocument();
    expect(choicesBody).toEqual({
      choices: [{ label: 'Ring the bell', target_scene_id: 'vns-2' }],
    });

    await user.click(within(card).getByRole('button', { name: 'Edit scene' }));
    expect(within(card).getByLabelText('Scene title')).toHaveValue('The gate');
    expect(within(card).getByLabelText('Speaker')).toHaveValue('Mara');
    expect(within(card).getByLabelText('Illustration prompt')).toHaveValue(
      'A foggy village gate at dawn',
    );
    const sceneText = within(card).getByLabelText('Scene text');
    await user.clear(sceneText);
    await user.type(sceneText, 'Fog covered the road.');
    await user.click(within(card).getByRole('button', { name: 'Save scene' }));
    expect(await within(card).findByText('Fog covered the road.')).toBeInTheDocument();
    expect(detailsBody).toEqual({
      title: 'The gate',
      speaker: 'Mara',
      text: 'Fog covered the road.',
      prompt: 'A foggy village gate at dawn',
    });
  });
});
