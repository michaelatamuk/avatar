import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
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
    let showBody: Record<string, unknown> | null = null;
    let cueBody: Record<string, unknown> | null = null;
    fetchMock = installFetchMock([
      {
        method: 'PUT',
        path: '/api/live-show/projects/lvs-1/cues/lsc-1',
        body: (request: RecordedRequest) => {
          cueBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...cue,
            title: 'Welcome back',
            duration_seconds: 240,
          };
        },
      },
      { path: '/api/live-show/projects', body: { projects: [] } },
      { method: 'POST', path: '/api/live-show/projects', status: 201, body: project },
      {
        method: 'PUT',
        path: '/api/live-show/projects/lvs-1',
        body: (request: RecordedRequest) => {
          showBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...project,
            title: 'Friday Workshop Live',
            host: 'Mara and Sam',
            intro: 'A longer live session.',
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<LiveShowStudio />, { route: '/studios/live-show' });
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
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
    await user.click(within(board).getByRole('button', { name: 'Copy rundown text' }));
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('Friday Workshop - rundown'),
    );
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('1. 00:00 - 05:00 Welcome (Intro)'),
    );
    expect(await within(board).findByRole('button', { name: 'Rundown copied' })).toBeInTheDocument();
    expect(within(board).getByText(/Welcome$/)).toBeInTheDocument();
    expect(within(board).getByText('00:00 – 05:00')).toBeInTheDocument();
    expect(within(board).getByText('Overlay: Welcome to Friday Workshop')).toBeInTheDocument();
    expect(within(board).getByText('Intro')).toBeInTheDocument();
    expect(within(board).getByText(/Host: Mara · 1 cue\(s\)/)).toBeInTheDocument();

    await user.click(within(board).getByRole('button', { name: 'Edit show' }));
    expect(within(board).getByLabelText('Show title')).toHaveValue('Friday Workshop');
    expect(within(board).getByLabelText('Host')).toHaveValue('Mara');
    expect(within(board).getByLabelText('Short intro')).toHaveValue('A two-hour live session.');
    await user.clear(within(board).getByLabelText('Show title'));
    await user.type(within(board).getByLabelText('Show title'), 'Friday Workshop Live');
    await user.clear(within(board).getByLabelText('Host'));
    await user.type(within(board).getByLabelText('Host'), 'Mara and Sam');
    await user.clear(within(board).getByLabelText('Short intro'));
    await user.type(within(board).getByLabelText('Short intro'), 'A longer live session.');
    await user.click(within(board).getByRole('button', { name: 'Save show' }));
    expect(
      await within(board).findByRole('heading', { name: 'Friday Workshop Live' }),
    ).toBeInTheDocument();
    expect(showBody).toEqual({
      title: 'Friday Workshop Live',
      host: 'Mara and Sam',
      intro: 'A longer live session.',
    });

    await user.click(within(board).getByRole('button', { name: 'Edit cue' }));
    expect(within(board).getByLabelText('Cue title')).toHaveValue('Welcome');
    expect(within(board).getByLabelText('Offset (s)')).toHaveValue(0);
    expect(within(board).getByLabelText('Duration (s)')).toHaveValue(300);
    expect(within(board).getByLabelText('Kind')).toHaveValue('intro');
    expect(within(board).getByLabelText('Overlay text')).toHaveValue(
      'Welcome to Friday Workshop',
    );
    await user.clear(within(board).getByLabelText('Cue title'));
    await user.type(within(board).getByLabelText('Cue title'), 'Welcome back');
    const durationField = within(board).getByLabelText('Duration (s)');
    await user.clear(durationField);
    await user.type(durationField, '240');
    await user.click(within(board).getByRole('button', { name: 'Save cue' }));
    expect(await within(board).findByText(/Welcome back/)).toBeInTheDocument();
    expect(
      within(board).getByText((content) => content.includes('00:00') && content.includes('04:00')),
    ).toBeInTheDocument();
    expect(cueBody).toEqual({
      title: 'Welcome back',
      offset_seconds: 0,
      duration_seconds: 240,
      kind: 'intro',
      overlay_text: 'Welcome to Friday Workshop',
      notes: '',
    });
  });
});
