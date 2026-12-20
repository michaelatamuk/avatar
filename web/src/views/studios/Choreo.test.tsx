import { afterEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock } from '../../test/fetchMock';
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
    fetchMock = installFetchMock([
      { path: '/api/choreo/projects', body: { projects: [] } },
      { method: 'POST', path: '/api/choreo/projects', status: 201, body: project },
    ]);
    const { user } = renderWithProviders(<ChoreoStudio />, { route: '/studios/choreo' });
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
    expect(within(board).getByText(/120 BPM/)).toBeInTheDocument();
    expect(within(board).getByText(/8 counts · ~4.0s/)).toBeInTheDocument();
    expect(within(board).getByText(/Step touch/)).toBeInTheDocument();
    expect(within(board).getByText('0–8')).toBeInTheDocument();
    expect(within(board).getByText(/0.0s – 4.0s · Two lines/)).toBeInTheDocument();
  });
});
