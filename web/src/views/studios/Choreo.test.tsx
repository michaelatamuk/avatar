import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { ChoreoStudio } from './ChoreoStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const move = {
  id: 'chm-1',
  order: 1,
  name: 'Step touch',
  counts: 8,
  instruction: 'Right then left, arms swing.',
  formation: 'Two lines',
};

const project = {
  id: 'cho-1',
  title: 'Lantern Shuffle',
  song_title: 'Paper Lanterns',
  bpm: 120,
  style: 'beginner',
  moves: [move],
  label: 'Local routine sheet',
  note: 'Local-only choreography sheet: moves and counts are yours.',
  created_at: NOW,
  updated_at: NOW,
  page_url: '/api/choreo/projects/cho-1/page',
  export_url: '/api/choreo/projects/cho-1/export?format=html',
  json_url: '/api/choreo/projects/cho-1/export?format=json',
};

describe('Choreo Studio', () => {
  it('creates a routine with counts timing and links the routine sheet', async () => {
    let projectBody: Record<string, unknown> | null = null;
    let moveBody: Record<string, unknown> | null = null;
    fetchMock = installFetchMock([
      {
        method: 'PUT',
        path: '/api/choreo/projects/cho-1/moves/chm-1',
        body: (request: RecordedRequest) => {
          moveBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...move,
            name: 'Step touch 2',
            counts: 4,
            instruction: 'Four count step',
          };
        },
      },
      { path: '/api/choreo/projects', body: { projects: [] } },
      { method: 'POST', path: '/api/choreo/projects', status: 201, body: project },
      {
        method: 'PUT',
        path: '/api/choreo/projects/cho-1',
        body: (request: RecordedRequest) => {
          projectBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...project,
            title: 'Lantern Shuffle Two',
            bpm: 132,
            style: 'stage',
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<ChoreoStudio />, { route: '/studios/choreo' });
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    await screen.findByRole('heading', { name: 'Write a dance routine sheet' });
    await user.type(screen.getByLabelText('Routine title'), 'Lantern Shuffle');
    await user.type(screen.getByLabelText('Song title'), 'Paper Lanterns');
    const bpm = screen.getByLabelText('BPM');
    await user.clear(bpm);
    await user.type(bpm, '120');
    await user.click(screen.getByRole('button', { name: 'Create routine' }));

    const board = await screen.findByRole('region', { name: 'Routine timeline' });
    expect(within(board).getByRole('link', { name: 'Download HTML routine' })).toHaveAttribute(
      'href',
      '/api/choreo/projects/cho-1/export?format=html',
    );
    expect(within(board).getByRole('link', { name: 'Download JSON' })).toHaveAttribute(
      'href',
      '/api/choreo/projects/cho-1/export?format=json',
    );
    expect(within(board).getByRole('link', { name: 'Download PDF routine' })).toHaveAttribute(
      'href',
      '/api/choreo/projects/cho-1/export?format=pdf',
    );
    await user.click(within(board).getByRole('button', { name: 'Copy routine text' }));
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('Lantern Shuffle - routine sheet'),
    );
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Step touch (8 counts'));
    expect(
      await within(board).findByRole('button', { name: 'Routine copied' }),
    ).toBeInTheDocument();
    expect(within(board).getByText(/120 BPM/)).toBeInTheDocument();
    expect(within(board).getByText(/8 counts · ~4.0s/)).toBeInTheDocument();
    expect(within(board).getByText(/Step touch/)).toBeInTheDocument();
    expect(within(board).getByText('0–8')).toBeInTheDocument();
    expect(within(board).getByText(/0.0s – 4.0s · Two lines/)).toBeInTheDocument();

    await user.click(within(board).getByRole('button', { name: 'Edit routine' }));
    expect(within(board).getByLabelText('Routine title')).toHaveValue('Lantern Shuffle');
    expect(within(board).getByLabelText('Song title')).toHaveValue('Paper Lanterns');
    expect(within(board).getByLabelText('BPM')).toHaveValue(120);
    await user.clear(within(board).getByLabelText('Routine title'));
    await user.type(within(board).getByLabelText('Routine title'), 'Lantern Shuffle Two');
    const editBpm = within(board).getByLabelText('BPM');
    await user.clear(editBpm);
    await user.type(editBpm, '132');
    await user.clear(within(board).getByLabelText('Style'));
    await user.type(within(board).getByLabelText('Style'), 'stage');
    await user.click(within(board).getByRole('button', { name: 'Save routine' }));
    expect(
      await within(board).findByRole('heading', { name: 'Lantern Shuffle Two' }),
    ).toBeInTheDocument();
    expect(projectBody).toEqual({
      title: 'Lantern Shuffle Two',
      song_title: 'Paper Lanterns',
      bpm: 132,
      style: 'stage',
    });

    await user.click(within(board).getByRole('button', { name: 'Edit move' }));
    expect(within(board).getByLabelText('Move name')).toHaveValue('Step touch');
    expect(within(board).getByLabelText('Counts')).toHaveValue(8);
    expect(within(board).getByLabelText('Instruction')).toHaveValue(
      'Right then left, arms swing.',
    );
    expect(within(board).getByLabelText('Formation')).toHaveValue('Two lines');
    await user.clear(within(board).getByLabelText('Move name'));
    await user.type(within(board).getByLabelText('Move name'), 'Step touch 2');
    const editCounts = within(board).getByLabelText('Counts');
    await user.clear(editCounts);
    await user.type(editCounts, '4');
    await user.clear(within(board).getByLabelText('Instruction'));
    await user.type(within(board).getByLabelText('Instruction'), 'Four count step');
    await user.click(within(board).getByRole('button', { name: 'Save move' }));
    expect(await within(board).findByText(/Step touch 2/)).toBeInTheDocument();
    expect(within(board).getByText(/Four count step/)).toBeInTheDocument();
    expect(moveBody).toEqual({
      name: 'Step touch 2',
      counts: 4,
      instruction: 'Four count step',
      formation: 'Two lines',
    });
  });
});
