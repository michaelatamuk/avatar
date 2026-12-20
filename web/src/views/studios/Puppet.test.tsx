import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { PuppetStudio } from './PuppetStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const cast = [
  { id: 'fox', name: 'Rusty the Fox', color: '#d97706', trait: 'curious and quick' },
  { id: 'owl', name: 'Olive the Owl', color: '#6d28d9', trait: 'calm and wise' },
];

const scene = {
  id: 'pps-1',
  order: 1,
  title: 'The dark path',
  speaker_id: 'fox',
  text: 'Oh no, my lantern went out!',
  sound_effect: 'soft wind',
  narration_ready: false,
  narration_url: '',
  narration_note: '',
  narration_label: 'Synthetic narration',
};

const narratedScene = {
  ...scene,
  narration_ready: true,
  narration_url: '/api/puppet/projects/ppt-1/scenes/pps-1/narration',
  narration_note: "Synthetic narration generated locally with TTS. Labelled synthetic; no child voice cloning.",
  narration_label: 'Synthetic narration',
};

const project = {
  id: 'ppt-1',
  title: 'The Lost Lantern',
  moral: 'Asking for help is brave.',
  cast,
  scenes: [scene],
  label: 'Illustrated puppet play',
  note: 'Local-only kids puppet play: built-in puppet presets only, no child voice or face cloning.',
  created_at: NOW,
  updated_at: NOW,
  page_url: '/api/puppet/projects/ppt-1/page',
  export_url: '/api/puppet/projects/ppt-1/export?format=html',
};

describe('Puppet Studio', () => {
  it('creates a puppet play with a built-in cast and links the play reader', async () => {
    let editBody: Record<string, unknown> | null = null;
    let playBody: Record<string, unknown> | null = null;
    const editedPlay = {
      ...project,
      title: 'The Lost Lantern Two',
      moral: 'Sharing helps everyone.',
    };
    const editedScene = {
      ...scene,
      title: 'The bright path',
      speaker_id: 'owl',
      text: 'A bright path appeared.',
      sound_effect: 'soft chime',
    };
    fetchMock = installFetchMock([
      { path: '/api/puppet/projects', body: { projects: [] } },
      { method: 'POST', path: '/api/puppet/projects', status: 201, body: project },
      {
        method: 'PUT',
        path: '/api/puppet/projects/ppt-1',
        body: (request: RecordedRequest) => {
          playBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return editedPlay;
        },
      },
      {
        method: 'PUT',
        path: '/api/puppet/projects/ppt-1/scenes/pps-1',
        body: (request: RecordedRequest) => {
          editBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return editedScene;
        },
      },
      {
        method: 'POST',
        path: '/api/puppet/projects/ppt-1/scenes/pps-1/narration',
        body: narratedScene,
      },
    ]);
    const { user } = renderWithProviders(<PuppetStudio />, { route: '/studios/puppet' });
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    await screen.findByRole('heading', { name: 'Write a gentle puppet play for kids' });
    await user.type(screen.getByLabelText('Play title'), 'The Lost Lantern');
    await user.type(
      screen.getByLabelText(/What we practice/),
      'Asking for help is brave.',
    );
    await user.click(screen.getByRole('button', { name: 'Create puppet play' }));

    const board = await screen.findByRole('region', { name: 'Puppet play scenes' });
    expect(within(board).getByRole('link', { name: 'Download play HTML' })).toHaveAttribute(
      'href',
      '/api/puppet/projects/ppt-1/export?format=html',
    );
    expect(within(board).getByRole('link', { name: 'Download play JSON' })).toHaveAttribute(
      'href',
      '/api/puppet/projects/ppt-1/export?format=json',
    );
    await user.click(within(board).getByRole('button', { name: 'Copy play script' }));
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('The Lost Lantern - play script'),
    );
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('Rusty the Fox: Oh no, my lantern went out!'),
    );
    expect(
      await within(board).findByRole('button', { name: 'Play script copied' }),
    ).toBeInTheDocument();
    const sceneFilter = within(board).getByLabelText('Filter scenes');
    await user.type(sceneFilter, 'no such scene');
    expect(within(board).getByText('No scenes match this filter.')).toBeInTheDocument();
    await user.clear(sceneFilter);
    await user.type(sceneFilter, 'lantern');
    expect(within(board).getByText(/The dark path/)).toBeInTheDocument();
    await user.clear(sceneFilter);
    expect(within(board).getByRole('link', { name: 'Download script PDF' })).toHaveAttribute(
      'href',
      '/api/puppet/projects/ppt-1/export?format=pdf',
    );
    expect(within(board).getByRole('link', { name: 'Open play reader' })).toHaveAttribute(
      'href',
      '/api/puppet/projects/ppt-1/page',
    );
    expect(within(board).getByText('Olive the Owl')).toBeInTheDocument();
    expect(within(board).getAllByText('Rusty the Fox').length).toBeGreaterThan(0);
    expect(within(board).getByText(/Asking for help is brave/)).toBeInTheDocument();
    expect(within(board).getByText(/Oh no, my lantern went out/)).toBeInTheDocument();
    expect(within(board).getByText('Sound: soft wind')).toBeInTheDocument();

    await user.click(within(board).getByRole('button', { name: 'Edit scene' }));
    expect(within(board).getByLabelText('Scene title')).toHaveValue('The dark path');
    expect(within(board).getByLabelText('Speaker')).toHaveValue('fox');
    expect(within(board).getByLabelText('Sound effect')).toHaveValue('soft wind');
    await user.clear(within(board).getByLabelText('Scene title'));
    await user.type(within(board).getByLabelText('Scene title'), 'The bright path');
    await user.selectOptions(within(board).getByLabelText('Speaker'), 'owl');
    const sceneText = within(board).getByLabelText('Scene text');
    await user.clear(sceneText);
    await user.type(sceneText, 'A bright path appeared.');
    await user.clear(within(board).getByLabelText('Sound effect'));
    await user.type(within(board).getByLabelText('Sound effect'), 'soft chime');
    await user.click(within(board).getByRole('button', { name: 'Save scene' }));
    expect(await within(board).findByText('A bright path appeared.')).toBeInTheDocument();
    expect(within(board).getByText('Sound: soft chime')).toBeInTheDocument();
    expect(editBody).toEqual({
      title: 'The bright path',
      speaker_id: 'owl',
      text: 'A bright path appeared.',
      sound_effect: 'soft chime',
    });

    await user.click(screen.getByRole('button', { name: 'Generate narration' }));
    const audio = await screen.findByLabelText('Narration: The dark path');
    expect(audio).toHaveAttribute('src', '/api/puppet/projects/ppt-1/scenes/pps-1/narration');
    expect(screen.getByRole('link', { name: 'Download narration WAV' })).toHaveAttribute(
      'href',
      '/api/puppet/projects/ppt-1/scenes/pps-1/narration',
    );
    expect(screen.getAllByText(/Synthetic narration \(local TTS\)/).length).toBeGreaterThan(0);
    expect(screen.getByText(/no child voice cloning/)).toBeInTheDocument();

    await user.click(within(board).getByRole('button', { name: 'Edit play' }));
    expect(within(board).getByLabelText('Play title')).toHaveValue('The Lost Lantern');
    expect(within(board).getByLabelText('What we practice')).toHaveValue(
      'Asking for help is brave.',
    );
    await user.clear(within(board).getByLabelText('Play title'));
    await user.type(within(board).getByLabelText('Play title'), 'The Lost Lantern Two');
    await user.clear(within(board).getByLabelText('What we practice'));
    await user.type(within(board).getByLabelText('What we practice'), 'Sharing helps everyone.');
    await user.click(within(board).getByRole('button', { name: 'Save play' }));
    expect(
      await within(board).findByRole('heading', { name: 'The Lost Lantern Two' }),
    ).toBeInTheDocument();
    expect(within(board).getByText(/Sharing helps everyone\./)).toBeInTheDocument();
    expect(playBody).toEqual({
      title: 'The Lost Lantern Two',
      moral: 'Sharing helps everyone.',
    });
  });
});
