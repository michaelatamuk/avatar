import { afterEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { LiveShowStudio } from './LiveShowStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const cue = {
  id: 'lsc-1',
  order: 1,
  title: 'Welcome',
  kind: 'intro',
  kind_title: 'Intro',
  offset_seconds: 0,
  duration_seconds: 300,
  overlay_text: 'Welcome to Friday Workshop',
  notes: '',
};

const project = {
  id: 'lvs-1',
  title: 'Friday Workshop',
  host: 'Mara',
  intro: 'A two-hour live session.',
  cues: [cue],
  label: 'Local show rundown',
  note: 'Local-only show rundown: cues, timings and overlay text are yours.',
  created_at: NOW,
  updated_at: NOW,
  page_url: '/api/live-show/projects/lvs-1/page',
  export_url: '/api/live-show/projects/lvs-1/export?format=html',
  json_url: '/api/live-show/projects/lvs-1/export?format=json',
};

describe('Live Show Studio', () => {
  it('creates a rundown with a timed overlay cue and links exports', async () => {
    fetchMock = installFetchMock([
      { path: '/api/live-show/projects', body: { projects: [] } },
      { method: 'POST', path: '/api/live-show/projects', status: 201, body: project },
    ]);
    const { user } = renderWithProviders(<LiveShowStudio />, { route: '/studios/live-show' });
    await screen.findByRole('heading', { name: 'Plan a live show rundown' });
    await user.type(screen.getByLabelText('Show title'), 'Friday Workshop');
    await user.type(screen.getByLabelText('Host'), 'Mara');
    await user.click(screen.getByRole('button', { name: 'Create show' }));

    const board = await screen.findByRole('region', { name: 'Show rundown' });
    expect(within(board).getByRole('link', { name: 'Download HTML rundown' })).toHaveAttribute(
      'href',
      '/api/live-show/projects/lvs-1/export?format=html',
    );
    expect(within(board).getByRole('link', { name: 'Download JSON' })).toHaveAttribute(
      'href',
      '/api/live-show/projects/lvs-1/export?format=json',
    );
    expect(within(board).getByRole('link', { name: 'Download PDF rundown' })).toHaveAttribute(
      'href',
      '/api/live-show/projects/lvs-1/export?format=pdf',
    );
    expect(within(board).getByText(/Welcome$/)).toBeInTheDocument();
    expect(within(board).getByText('00:00 – 05:00')).toBeInTheDocument();
    expect(within(board).getByText('Overlay: Welcome to Friday Workshop')).toBeInTheDocument();
    expect(within(board).getByText('Intro')).toBeInTheDocument();
    expect(within(board).getByText(/Host: Mara · 1 cue\(s\)/)).toBeInTheDocument();
  });
});
