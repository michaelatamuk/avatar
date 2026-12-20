import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { MusicVideoStudio } from './MusicVideoStudio';

let fetchMock: FetchMock | null = null;

beforeEach(() => {
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:music-video-lipsync'),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    value: vi.fn(),
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const presets = {
  styles: [
    { id: 'cinematic', title: 'Cinematic' },
    { id: 'neon', title: 'Neon' },
    { id: 'watercolor', title: 'Watercolor' },
  ],
  motions: [
    { id: 'still', title: 'Still frame' },
    { id: 'zoom', title: 'Slow zoom' },
  ],
  label: 'AI-generated',
  local_only: true,
  note: 'Music Video Studio runs only on this machine.',
};

const song = {
  id: 'sing-1',
  title: 'Paper Lanterns',
  style: 'folk',
  style_title: 'Folk',
  voice: 'any',
  voice_title: 'Any voice',
  lyrics: 'Paper lanterns in the sky',
  seconds: 20,
  sample_rate: 16000,
  generator: 'local-demo',
  model: 'local-demo',
  label: 'AI-generated',
  audio_url: '/api/sing/songs/sing-1',
};

const sceneOne = {
  id: 'mvs-1',
  order: 1,
  section: 'Verse',
  lyrics_excerpt: 'Neon rain on the avenue',
  prompt: 'Midnight City, verse scene, Neon rain on the avenue',
  style: 'neon',
  image_id: '',
  image_url: '',
  image_generator: '',
  motion: 'still',
  duration: 4,
  sound_ids: [],
};

const sceneTwo = {
  ...sceneOne,
  id: 'mvs-2',
  order: 2,
  section: 'Chorus',
  lyrics_excerpt: 'We run into the night',
  prompt: 'Midnight City, chorus scene, We run into the night',
};

const renderRecord = {
  id: 'mvr-1',
  project_id: 'mv-1',
  project_title: 'Midnight City',
  format: 'gif',
  media_type: 'image/gif',
  filename: 'mvr-1.gif',
  bytes: 12000,
  width: 480,
  height: 270,
  fps: 4,
  duration_seconds: 8,
  audio_included: false,
  song_audio_url: '',
  used_placeholder: true,
  generator: 'local-demo',
  label: 'AI-generated',
  note: 'Local demo render: scene images animated with your motion hints into an animated GIF.',
  created_at: NOW,
  download_url: '/api/music-video/renders/mvr-1/download',
};

const project = {
  id: 'mv-1',
  title: 'Midnight City',
  song_id: 'sing-1',
  song_title: 'Paper Lanterns',
  song_style_title: 'Folk',
  song_audio_url: '/api/sing/songs/sing-1',
  persona_id: '',
  style: 'neon',
  status: 'draft',
  label: 'AI-generated',
  note: 'Local-only music video plan: scene images use the local image worker or the built-in Pillow demo renderer. Video render is not applied yet.',
  scenes: [sceneOne, sceneTwo],
  created_at: NOW,
  updated_at: NOW,
};

describe('Music Video Studio', () => {
  it('creates a scene board from lyrics, edits a scene, generates a local image and links the bundle', async () => {
    let createBody: Record<string, unknown> | null = null;
    let sceneUpdateBody: Record<string, unknown> | null = null;
    let projectUpdateBody: Record<string, unknown> | null = null;
    let imageRequested = false;
    const editedScene = {
      ...sceneOne,
      prompt: 'A paper lantern floating over a river',
      style: 'watercolor',
      motion: 'zoom',
      duration: 6,
    };
    const generatedScene = {
      ...editedScene,
      image_id: 'img-1',
      image_url: '/api/imagine/images/img-1',
      image_generator: 'local-demo',
    };

    fetchMock = installFetchMock([
      { path: '/api/music-video/presets', body: presets },
      { path: '/api/music-video/projects', body: { projects: [] } },
      { path: '/api/sing/songs', body: { songs: [song] } },
      {
        method: 'POST',
        path: '/api/music-video/projects',
        status: 201,
        body: (request: RecordedRequest) => {
          createBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return project;
        },
      },
      {
        method: 'PUT',
        path: '/api/music-video/projects/mv-1',
        body: (request: RecordedRequest) => {
          projectUpdateBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...project,
            title: 'Midnight City Two',
            song_id: '',
            song_title: '',
            song_style_title: '',
            song_audio_url: '',
            persona_id: '',
            style: 'cinematic',
          };
        },
      },
      {
        method: 'PUT',
        path: '/api/music-video/projects/mv-1/scenes/mvs-1',
        body: (request: RecordedRequest) => {
          sceneUpdateBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return editedScene;
        },
      },
      {
        method: 'POST',
        path: '/api/music-video/projects/mv-1/scenes/mvs-1/image',
        body: () => {
          imageRequested = true;
          return generatedScene;
        },
      },
      { path: '/api/music-video/projects/mv-1/renders', body: { renders: [] } },
      {
        method: 'POST',
        path: '/api/music-video/projects/mv-1/render',
        status: 201,
        body: renderRecord,
      },
    ]);

    const { user } = renderWithProviders(<MusicVideoStudio />, {
      route: '/studios/music-video',
    });
    await screen.findByRole('heading', { name: 'Turn a song into a scene board' });
    await screen.findByRole('option', { name: /Paper Lanterns/ });

    await user.type(screen.getByLabelText('Project title'), 'Midnight City');
    await user.selectOptions(screen.getByLabelText('Song from Sing (optional)'), 'sing-1');
    await user.selectOptions(screen.getByLabelText('Default scene style'), 'neon');
    const lyricsField = screen.getByLabelText(/Lyrics or scene beats/);
    await user.click(lyricsField);
    await user.paste('[Verse]\nNeon rain on the avenue\n[Chorus]\nWe run into the night');
    await user.click(screen.getByRole('button', { name: 'Create scene board' }));

    await screen.findByRole('heading', { name: 'Midnight City' });
    expect(createBody).toMatchObject({
      title: 'Midnight City',
      song_id: 'sing-1',
      style: 'neon',
    });
    expect(String(createBody!.lyrics)).toContain('[Chorus]');
    const board = screen.getByRole('region', { name: 'Scene board' });
    expect(within(board).getByText('Scene 1')).toBeInTheDocument();
    expect(within(board).getByText('Scene 2')).toBeInTheDocument();
    expect(within(board).getByText(/Paper Lanterns/)).toBeInTheDocument();
    expect(within(board).getByText(/Folk/)).toBeInTheDocument();
    expect(
      within(board).getByRole('link', { name: 'Download scene board JSON' }),
    ).toHaveAttribute('href', '/api/music-video/projects/mv-1/bundle');
    const sceneFilter = within(board).getByLabelText('Filter scenes');
    await user.type(sceneFilter, 'no such scene');
    expect(within(board).getByText('No scenes match this filter.')).toBeInTheDocument();
    await user.clear(sceneFilter);
    await user.type(sceneFilter, 'Chorus');
    expect(board.querySelector('[data-scene="mvs-2"]')).not.toBeNull();
    expect(board.querySelector('[data-scene="mvs-1"]')).toBeNull();
    await user.clear(sceneFilter);

    const firstCard = board.querySelector('[data-scene="mvs-1"]') as HTMLElement;
    const promptField = within(firstCard).getByLabelText('Scene prompt');
    await user.clear(promptField);
    await user.type(promptField, 'A paper lantern floating over a river');
    await user.selectOptions(within(firstCard).getByLabelText('Style'), 'watercolor');
    await user.selectOptions(within(firstCard).getByLabelText('Motion'), 'zoom');
    await user.selectOptions(within(firstCard).getByLabelText('Seconds'), '6');
    await user.click(within(firstCard).getByRole('button', { name: 'Generate image' }));

    await screen.findByRole('img', { name: 'Verse scene artwork' });
    expect(imageRequested).toBe(true);
    expect(sceneUpdateBody).toMatchObject({
      prompt: 'A paper lantern floating over a river',
      style: 'watercolor',
      motion: 'zoom',
      duration: 6,
    });
    await waitFor(() =>
      expect(within(firstCard).getByText('Local demo')).toBeInTheDocument(),
    );
    expect(
      within(firstCard).getByText('Scene image made locally with the built-in demo renderer.'),
    ).toBeInTheDocument();

    await user.click(within(board).getByRole('button', { name: 'Render preview' }));
    const renderPanel = await screen.findByLabelText('Latest render');
    expect(within(renderPanel).getByText(/GIF · 8s · 480×270/)).toBeInTheDocument();
    expect(
      within(renderPanel).getByRole('img', { name: 'Music video render: Midnight City' }),
    ).toHaveAttribute('src', '/api/music-video/renders/mvr-1/download');
    expect(
      within(renderPanel).getByRole('link', { name: 'Download GIF' }),
    ).toHaveAttribute('href', '/api/music-video/renders/mvr-1/download');
    expect(within(renderPanel).getByText(/No audio muxed/)).toBeInTheDocument();

    await user.click(within(board).getByRole('button', { name: 'Edit project' }));
    expect(within(board).getByLabelText('Project title')).toHaveValue('Midnight City');
    expect(within(board).getByLabelText('Song from Sing (optional)')).toHaveValue('sing-1');
    expect(within(board).getByLabelText('Default scene style')).toHaveValue('neon');
    await user.clear(within(board).getByLabelText('Project title'));
    await user.type(within(board).getByLabelText('Project title'), 'Midnight City Two');
    await user.selectOptions(within(board).getByLabelText('Song from Sing (optional)'), '');
    await user.selectOptions(within(board).getByLabelText('Default scene style'), 'cinematic');
    await user.click(within(board).getByRole('button', { name: 'Save project' }));
    expect(
      await within(board).findByRole('heading', { name: 'Midnight City Two' }),
    ).toBeInTheDocument();
    expect(projectUpdateBody).toEqual({
      title: 'Midnight City Two',
      song_id: '',
      persona_id: '',
      style: 'cinematic',
    });
  });
});


describe('Music Video sound backing and unified render', () => {
  const soundClip = (id: string, title: string) => ({
    id,
    title,
    prompt: '',
    preset: '',
    preset_title: '',
    duration: 3,
    sample_rate: 16000,
    generator: 'local-demo',
    model: 'local-demo',
    label: 'AI-generated',
    note: '',
    created_at: NOW,
    audio_url: `/api/sound/clips/${id}`,
  });

  it('saves sound backing and renders scenes with lip-sync', async () => {
    let soundUpdateBody: Record<string, unknown> | null = null;
    const captured: { unifiedBody?: BodyInit | null } = {};
    const withPersona = { ...project, persona_id: 'persona-1' };
    const unifiedRender = {
      ...renderRecord,
      id: 'mvr-unified',
      format: 'mp4',
      media_type: 'video/mp4',
      filename: 'mvr-unified.mp4',
      download_url: '/api/music-video/renders/mvr-unified/download',
      lip_sync_included: true,
    };
    fetchMock = installFetchMock([
      { path: '/api/music-video/presets', body: presets },
      { path: '/api/music-video/projects', body: { projects: [withPersona] } },
      { path: '/api/sing/songs', body: { songs: [song] } },
      {
        path: '/api/sound/clips',
        body: {
          clips: [
            soundClip('snd-1', 'Rain'),
            soundClip('snd-2', 'Thunder'),
            soundClip('snd-3', 'Wind'),
            soundClip('snd-4', 'Birds'),
          ],
        },
      },
      {
        method: 'PUT',
        path: '/api/music-video/projects/mv-1',
        body: (request: RecordedRequest) => {
          soundUpdateBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return { ...withPersona, sound_ids: soundUpdateBody.sound_ids };
        },
      },
      { path: '/api/music-video/projects/mv-1/renders', body: { renders: [] } },
      {
        method: 'POST',
        path: '/api/music-video/projects/mv-1/render-unified',
        status: 201,
        body: (request: RecordedRequest) => {
          captured.unifiedBody = request.body;
          return unifiedRender;
        },
      },
    ]);
    const { user } = renderWithProviders(<MusicVideoStudio />, {
      route: '/studios/music-video',
    });
    const board = await screen.findByRole('region', { name: 'Scene board' });
    const soundGroup = await within(board).findByRole('group', { name: 'Sound backing' });
    await user.click(within(soundGroup).getByRole('checkbox', { name: 'Rain' }));
    await user.click(within(soundGroup).getByRole('checkbox', { name: 'Thunder' }));
    await user.click(within(soundGroup).getByRole('button', { name: 'Save sound backing' }));
    await waitFor(() =>
      expect(soundUpdateBody).toEqual({ sound_ids: ['snd-1', 'snd-2'] }),
    );

    await user.click(within(board).getByRole('button', { name: 'Render scenes + lip-sync' }));
    const renderPanel = await screen.findByLabelText('Latest render');
    expect(captured.unifiedBody).toBeInstanceOf(FormData);
    expect((captured.unifiedBody as FormData).get('persona_id')).toBe('persona-1');
    expect(within(renderPanel).getByText(/Lip-sync included/)).toBeInTheDocument();
    expect(
      within(renderPanel).getByRole('link', { name: 'Download MP4' }),
    ).toHaveAttribute('href', '/api/music-video/renders/mvr-unified/download');
  });

  it('shows the server error when unified rendering fails', async () => {
    const withPersona = { ...project, persona_id: 'persona-1' };
    fetchMock = installFetchMock([
      { path: '/api/music-video/presets', body: presets },
      { path: '/api/music-video/projects', body: { projects: [withPersona] } },
      { path: '/api/sing/songs', body: { songs: [song] } },
      { path: '/api/sound/clips', body: { clips: [] } },
      { path: '/api/music-video/projects/mv-1/renders', body: { renders: [] } },
      {
        method: 'POST',
        path: '/api/music-video/projects/mv-1/render-unified',
        status: 500,
        body: { detail: 'Unified render needs ffmpeg and a lip-sync worker.' },
      },
    ]);
    const { user } = renderWithProviders(<MusicVideoStudio />, {
      route: '/studios/music-video',
    });
    const board = await screen.findByRole('region', { name: 'Scene board' });
    await user.click(within(board).getByRole('button', { name: 'Render scenes + lip-sync' }));
    expect(
      await within(board).findByText('Unified render needs ffmpeg and a lip-sync worker.'),
    ).toBeInTheDocument();
  });
});

describe('Music Video lip-sync clip', () => {
  it('renders a lip-sync singing clip for a project with song and persona', async () => {
    let clipRequested = false;
    const withPersona = { ...project, persona_id: 'persona-1' };
    fetchMock = installFetchMock([
      { path: '/api/music-video/presets', body: presets },
      { path: '/api/music-video/projects', body: { projects: [withPersona] } },
      { path: '/api/sing/songs', body: { songs: [song] } },
      { path: '/api/music-video/projects/mv-1/renders', body: { renders: [] } },
      {
        method: 'POST',
        path: '/api/sing/songs/sing-1/clip',
        body: () => {
          clipRequested = true;
          return {};
        },
      },
    ]);
    const { user } = renderWithProviders(<MusicVideoStudio />, {
      route: '/studios/music-video',
    });
    await screen.findByRole('heading', { name: 'Midnight City' });
    const panel = await screen.findByLabelText('Lip-sync singing clip');
    await user.click(within(panel).getByRole('button', { name: 'Make lip-sync clip' }));
    const video = await within(panel).findByLabelText(
      'AI-generated lip-sync clip: Midnight City',
    );
    expect(clipRequested).toBe(true);
    expect(video).toHaveAttribute('src', 'blob:music-video-lipsync');
    expect(within(panel).getByRole('button', { name: 'Download lip-sync clip' })).toBeInTheDocument();
  });
});
