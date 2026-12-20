import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { StoryboardStudio } from './StoryboardStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const info = {
  styles: [
    { id: 'cinematic', title: 'Cinematic' },
    { id: 'neon', title: 'Neon' },
  ],
  durations: [2, 3, 5],
  label: 'AI-generated',
  local_only: true,
  note: 'Storyboard Studio runs only on this machine.',
};

const panelOne = {
  id: 'sbp-1',
  order: 1,
  prompt: 'The Lantern Road: Mara: The road is not safe tonight.',
  dialogue: 'The road is not safe tonight.',
  speaker: 'Mara',
  duration: 3,
  image_id: '',
  image_url: '',
  image_generator: '',
};

const panelTwo = {
  ...panelOne,
  id: 'sbp-2',
  order: 2,
  prompt: 'The Lantern Road: Wide shot of the foggy gate.',
  dialogue: '',
  speaker: '',
};

const project = {
  id: 'sb-1',
  title: 'The Lantern Road',
  script: 'Mara: The road is not safe tonight.\nWide shot of the foggy gate.',
  style: 'neon',
  persona_id: '',
  status: 'draft',
  label: 'AI-generated',
  note: 'Local-only storyboard: panel images use the local image worker or the built-in Pillow demo renderer.',
  panels: [panelOne, panelTwo],
  created_at: NOW,
  updated_at: NOW,
};

describe('Storyboard Studio', () => {
  it('creates a storyboard from a script, edits a panel, generates art and links exports', async () => {
    let createBody: Record<string, unknown> | null = null;
    let panelBody: Record<string, unknown> | null = null;
    const edited = {
      ...panelOne,
      prompt: 'A foggy gate at dawn',
      speaker: 'Narrator',
      dialogue: 'Nothing moved yet.',
      duration: 5,
    };
    const generated = {
      ...edited,
      image_id: 'img-sb-1',
      image_url: '/api/imagine/images/img-sb-1',
      image_generator: 'worker-model',
    };
    let projectBody: Record<string, unknown> | null = null;
    fetchMock = installFetchMock([
      {
        method: 'PUT',
        path: '/api/storyboard/projects/sb-1',
        body: (request: RecordedRequest) => {
          projectBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...project,
            title: 'The Lantern Road Two',
            style: 'cinematic',
            script: 'A new opening beat.',
            panels: [panelOne, panelTwo],
          };
        },
      },
      { path: '/api/storyboard/info', body: info },
      { path: '/api/storyboard/projects', body: { projects: [] } },
      {
        method: 'POST',
        path: '/api/storyboard/projects',
        status: 201,
        body: (request: RecordedRequest) => {
          createBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return project;
        },
      },
      {
        method: 'PUT',
        path: '/api/storyboard/projects/sb-1/panels/sbp-1',
        body: (request: RecordedRequest) => {
          panelBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return edited;
        },
      },
      {
        method: 'POST',
        path: '/api/storyboard/projects/sb-1/panels/sbp-1/image',
        body: generated,
      },
    ]);
    const { user } = renderWithProviders(<StoryboardStudio />, {
      route: '/studios/storyboard',
    });
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    await screen.findByRole('heading', { name: 'Turn a script into a storyboard' });
    await screen.findByRole('option', { name: 'Cinematic' });

    await user.type(screen.getByLabelText('Project title'), 'The Lantern Road');
    await user.selectOptions(screen.getByLabelText('Default panel style'), 'neon');
    const scriptField = screen.getByLabelText(/Script or scene beats/);
    await user.click(scriptField);
    await user.paste('Mara: The road is not safe tonight.\nWide shot of the foggy gate.');
    await user.click(screen.getByRole('button', { name: 'Create storyboard' }));

    await screen.findByRole('heading', { name: 'The Lantern Road' });
    expect(createBody).toMatchObject({
      title: 'The Lantern Road',
      style: 'neon',
    });
    expect(String(createBody!.script)).toContain('Wide shot of the foggy gate.');
    const board = screen.getByRole('region', { name: 'Storyboard panels' });
    expect(within(board).getByText('2 panels · AI-generated · local-only')).toBeInTheDocument();
    expect(within(board).getByRole('link', { name: 'Export HTML' })).toHaveAttribute(
      'href',
      '/api/storyboard/projects/sb-1/export?format=html',
    );
    expect(within(board).getByRole('link', { name: 'Export PDF' })).toHaveAttribute(
      'href',
      '/api/storyboard/projects/sb-1/export?format=pdf',
    );
    expect(within(board).getByRole('link', { name: 'Export JSON' })).toHaveAttribute(
      'href',
      '/api/storyboard/projects/sb-1/export?format=json',
    );
    expect(within(board).getByRole('link', { name: 'Export CSV' })).toHaveAttribute(
      'href',
      '/api/storyboard/projects/sb-1/export?format=csv',
    );
    const panelFilter = within(board).getByLabelText('Filter panels');
    await user.type(panelFilter, 'no such panel');
    expect(within(board).getByText('No panels match this filter.')).toBeInTheDocument();
    await user.clear(panelFilter);
    await user.type(panelFilter, 'Wide shot');
    expect(within(board).getByDisplayValue(/Wide shot of the foggy gate/)).toBeInTheDocument();
    await user.clear(panelFilter);
    await user.click(within(board).getByRole('button', { name: 'Copy shot list' }));
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('The Lantern Road - shot list'),
    );
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('Mara: The road is not safe tonight.'),
    );
    expect(await within(board).findByRole('button', { name: 'Shot list copied' })).toBeInTheDocument();

    const first = board.querySelector('[data-panel="sbp-1"]') as HTMLElement;
    const prompt = within(first).getByLabelText('Panel prompt');
    await user.clear(prompt);
    await user.type(prompt, 'A foggy gate at dawn');
    const speaker = within(first).getByLabelText('Speaker');
    await user.clear(speaker);
    await user.type(speaker, 'Narrator');
    const dialogue = within(first).getByLabelText('Dialogue or caption');
    await user.clear(dialogue);
    await user.type(dialogue, 'Nothing moved yet.');
    await user.selectOptions(within(first).getByLabelText('Seconds'), '5');
    await user.click(within(first).getByRole('button', { name: 'Generate image' }));

    await screen.findByRole('img', { name: 'Panel 1 artwork' });
    expect(panelBody).toEqual({
      prompt: 'A foggy gate at dawn',
      speaker: 'Narrator',
      dialogue: 'Nothing moved yet.',
      duration: 5,
    });
    expect(within(first).getByText('Local image model')).toBeInTheDocument();
    expect(
      within(first).getByText('Panel image made locally by the worker image model.'),
    ).toBeInTheDocument();

    await user.click(within(board).getByRole('button', { name: 'Edit storyboard' }));
    expect(within(board).getByLabelText('Project title')).toHaveValue('The Lantern Road');
    expect(within(board).getByLabelText('Default panel style')).toHaveValue('neon');
    expect(within(board).getByLabelText('Script or scene beats')).toHaveValue(
      'Mara: The road is not safe tonight.\nWide shot of the foggy gate.',
    );
    await user.clear(within(board).getByLabelText('Project title'));
    await user.type(within(board).getByLabelText('Project title'), 'The Lantern Road Two');
    await user.selectOptions(within(board).getByLabelText('Default panel style'), 'cinematic');
    await user.clear(within(board).getByLabelText('Script or scene beats'));
    await user.type(within(board).getByLabelText('Script or scene beats'), 'A new opening beat.');
    await user.click(within(board).getByRole('button', { name: 'Save storyboard' }));
    expect(
      await within(board).findByRole('heading', { name: 'The Lantern Road Two' }),
    ).toBeInTheDocument();
    expect(projectBody).toEqual({
      title: 'The Lantern Road Two',
      script: 'A new opening beat.',
      style: 'cinematic',
      persona_id: '',
    });
  });

  it('narrates a panel and toggles the voiced animatic player', async () => {
    let narrationBody: Record<string, unknown> | null = null;
    const narrated = {
      ...panelOne,
      narration_ready: true,
      narration_url: '/api/storyboard/projects/sb-1/panels/sbp-1/narration',
      narration_bytes: 1234,
      narration_language: 'en',
      narration_voice_id: 'default',
      narration_note: 'Synthetic narration generated locally.',
    };
    fetchMock = installFetchMock([
      { path: '/api/storyboard/info', body: info },
      { path: '/api/storyboard/projects', body: { projects: [project] } },
      {
        method: 'POST',
        path: '/api/storyboard/projects/sb-1/panels/sbp-1/narration',
        body: (request: RecordedRequest) => {
          narrationBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return narrated;
        },
      },
    ]);
    const { user } = renderWithProviders(<StoryboardStudio />, {
      route: '/studios/storyboard',
    });
    const board = await screen.findByRole('region', { name: 'Storyboard panels' });

    await user.click(within(board).getByRole('button', { name: 'Play voiced animatic' }));
    expect(within(board).getByText('Panel 1 of 2')).toBeInTheDocument();
    await user.click(within(board).getByRole('button', { name: 'Stop' }));
    expect(within(board).getByRole('button', { name: 'Play voiced animatic' })).toBeInTheDocument();

    const first = board.querySelector('[data-panel="sbp-1"]') as HTMLElement;
    await user.click(within(first).getByRole('button', { name: 'Narrate panel' }));
    expect(narrationBody).toEqual({ language: 'en', voice_id: 'default' });
    expect(await within(first).findByText('Synthetic narration generated locally.')).toBeInTheDocument();
    expect(within(first).getByText('Synthetic narration')).toBeInTheDocument();
    const audio = first.querySelector('audio') as HTMLAudioElement;
    expect(audio).not.toBeNull();
    expect(audio.getAttribute('src')).toBe(
      '/api/storyboard/projects/sb-1/panels/sbp-1/narration?t=1234',
    );
  });
});
