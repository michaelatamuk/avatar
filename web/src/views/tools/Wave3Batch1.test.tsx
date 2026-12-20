import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';

vi.mock('../../state/VoiceProvider', () => ({
  useVoice: () => ({
    voices: [{ id: 'default', name: 'Default voice', languages: ['en'], clone: false }],
    defaultVoiceId: 'default',
    synthesize: vi.fn(async () => new Blob(['RIFF'], { type: 'audio/wav' })),
  }),
}));

import { wave3CapabilityState, wave3Info, type Wave3Capability } from '../../api/wave3';
import { ImagineStudio } from '../imagine/ImagineStudio';
import { LookbookStudio } from '../studios/LookbookStudio';
import { MusicVideoStudio } from '../studios/MusicVideoStudio';
import { OtherToolsView } from '../studios/OtherToolsView';
import { PodcastStudio } from '../studios/PodcastStudio';
import { DiagramPanel } from './DiagramPanel';
import { MixMasterPanel } from './MixMasterPanel';
import { VectorPanel } from './VectorPanel';

let fetchMock: FetchMock | null = null;

beforeEach(() => {
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:wave3-download'),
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
  vi.restoreAllMocks();
});

const NOW = '2026-01-15T10:00:00Z';

const diagramPresetsFixture = {
  presets: [
    { id: 'calm', title: 'Calm' },
    { id: 'dark', title: 'Dark' },
    { id: 'forest', title: 'Forest' },
  ],
  default: 'calm',
  kinds: ['flowchart', 'mindmap'],
  formats: ['svg', 'html', 'json'],
  label: 'Local diagram',
  local_only: true,
  worker_required: false,
  note: 'Rendered locally with deterministic SVG layout; no LLM or network call is used.',
};

const diagramResultFixture = {
  svg:
    '<svg xmlns="http://www.w3.org/2000/svg" width="420" height="220" viewBox="0 0 420 220">' +
    '<title>Launch plan</title><g data-node="n0"><rect x="10" y="10" width="80" height="40"/>' +
    '<text><tspan>Idea</tspan></text></g><g data-node="n1"><rect x="140" y="10" width="80" ' +
    'height="40"/><text><tspan>Build</tspan></text></g></svg>',
  nodes: [
    {
      id: 'n0',
      label: 'Idea',
      kind: 'root',
      parent: null,
      depth: 0,
      x: 10,
      y: 10,
      width: 80,
      height: 40,
    },
    {
      id: 'n1',
      label: 'Build',
      kind: 'node',
      parent: null,
      depth: 1,
      x: 140,
      y: 10,
      width: 80,
      height: 40,
    },
  ],
  edges: [{ from: 'n0', to: 'n1', kind: 'flow' }],
  title: 'Launch plan',
  style: 'dark',
  style_title: 'Dark',
  kind: 'flowchart',
  node_count: 2,
  edge_count: 1,
  label: 'Local diagram',
  note: 'Rendered locally with deterministic SVG layout; no LLM or network call is used.',
};

const vectorResultFixture = {
  svg:
    '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 120 120">' +
    '<title>Lantern (badge vector)</title><circle cx="60" cy="60" r="53" fill="#fff0e3"/>' +
    '<rect x="34" y="36" width="52" height="56" rx="18" fill="#f2a65a"/></svg>',
  icon: 'lantern',
  title: 'Lantern',
  prompt: 'cozy lantern',
  style: 'badge',
  palette: 'sunset',
  palette_title: 'Sunset',
  size: 240,
  fallback: false,
  seed: 'abc123',
  label: 'Local vector SVG',
  note: 'Deterministic local template SVG; StarVector/LLM optional later.',
};

const mixInfoFixture = {
  presets: [
    {
      id: 'clean',
      title: 'Clean and level',
      description: 'Gentle high-pass, light compression and limiter.',
      target: 'Tidy clean-up + safety limiter',
    },
    {
      id: 'loudness',
      title: 'Loudness -14 LUFS',
      description: 'Streaming loudness normalisation to -14 LUFS.',
      target: '-14 LUFS',
    },
    {
      id: 'podcast',
      title: 'Podcast -16 LUFS',
      description: 'Spoken-word loudness normalisation to -16 LUFS.',
      target: '-16 LUFS',
    },
    {
      id: 'broadcast',
      title: 'Broadcast -23 LUFS',
      description: 'Stricter broadcast loudness normalisation to -23 LUFS.',
      target: '-23 LUFS',
    },
    {
      id: 'peak',
      title: 'Peak normalize (-1 dBFS)',
      description: 'Measures the loudest peak and scales the clip to -1 dBFS.',
      target: '-1 dBFS peak',
    },
  ],
  ffmpeg_available: true,
  label: 'Local audio master',
  local_only: true,
  worker_required: false,
  note: 'Local ffmpeg loudness/peak normalisation presets (basic mastering) run on this machine; no cloud audio service is called. Matchering/DeepAFx optional later.',
};

const mixRecordFixture = {
  id: 'mix-1',
  preset: 'podcast',
  preset_title: 'Podcast -16 LUFS',
  preset_target: '-16 LUFS',
  filename: 'tone.wav',
  input_bytes: 16044,
  bytes: 88244,
  format: 'wav',
  audio_url: '/api/mix-master/clips/mix-1',
  download_url: '/api/mix-master/clips/mix-1/download',
  label: 'Local audio master',
  note: 'Normalised locally with ffmpeg (Podcast -16 LUFS); basic loudness/peak mastering only - no cloud or neural mastering model is used.',
  measured: {
    input: { mean_volume_db: -21.4, max_volume_db: -18.4 },
    output: { mean_volume_db: -17, max_volume_db: -1.5 },
    preset_target: '-16 LUFS',
  },
  created_at: NOW,
};

const wave3InfoFixture = {
  batch: 'wave3-batch1',
  capabilities: [
    {
      id: 'diagram',
      title: 'Diagram',
      description: 'Outline to local SVG diagram.',
      local_only: true,
      worker_required: false,
      available: true,
      label: 'Local diagram',
      note: diagramResultFixture.note,
      missing_worker_note: 'Nothing extra is needed.',
    },
    {
      id: 'vector',
      title: 'Vector',
      description: 'Prompt to local template SVG.',
      local_only: true,
      worker_required: false,
      available: true,
      label: 'Local vector SVG',
      note: vectorResultFixture.note,
      missing_worker_note: 'Nothing extra is needed.',
    },
    {
      id: 'mix_master',
      title: 'Mix / Master',
      description: 'Local ffmpeg loudness/peak normalisation.',
      local_only: true,
      worker_required: false,
      available: false,
      label: 'Local audio master',
      note: 'Local ffmpeg was not found, so Mix/Master is disabled and no fake master is produced.',
      missing_worker_note:
        'Needs a local ffmpeg binary (set AVATAR_FFMPEG_PATH or put ffmpeg on PATH).',
    },
  ],
  label: 'Wave 3 local-only abilities',
  local_only: true,
  worker_required: false,
  note: 'Wave 3 batch 1 abilities run on this machine only with deterministic local fallbacks. No cloud service is called and no GPU worker is required.',
  missing_worker_pattern: {
    available: false,
    badge: 'Needs local setup',
    note: 'Show capability.missing_worker_note instead of faking output.',
  },
};

describe('Wave 3 capability info', () => {
  it('fetches capabilities and maps unavailable abilities to an honest state', async () => {
    fetchMock = installFetchMock([{ path: '/api/wave3/info', body: wave3InfoFixture }]);
    const info = await wave3Info();
    expect(fetchMock.calls[0].url).toBe('/api/wave3/info');
    expect(info.batch).toBe('wave3-batch1');
    expect(info.local_only).toBe(true);
    expect(info.worker_required).toBe(false);
    expect(info.capabilities.map((item) => item.id)).toEqual(['diagram', 'vector', 'mix_master']);
    for (const capability of info.capabilities) {
      expect(capability.local_only).toBe(true);
      expect(capability.worker_required).toBe(false);
    }
    const mix = info.capabilities[2] as Wave3Capability;
    expect(wave3CapabilityState(mix)).toEqual({
      available: false,
      badge: 'Needs local setup',
      note: 'Needs a local ffmpeg binary (set AVATAR_FFMPEG_PATH or put ffmpeg on PATH).',
    });
    const diagram = wave3CapabilityState(info.capabilities[0]);
    expect(diagram.available).toBe(true);
    expect(diagram.badge).toBe('Local diagram');
    expect(diagram.note).toBe(diagramResultFixture.note);
  });
});

describe('Wave 3 diagram panel', () => {
  it('renders a diagram from an outline and downloads SVG and HTML', async () => {
    let renderBody: Record<string, unknown> | null = null;
    const exportFormats: string[] = [];
    fetchMock = installFetchMock([
      { path: '/api/diagram/presets', body: diagramPresetsFixture },
      {
        method: 'POST',
        path: '/api/diagram/render',
        body: (request: RecordedRequest) => {
          renderBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return diagramResultFixture;
        },
      },
      {
        method: 'POST',
        path: '/api/diagram/export',
        contentType: 'text/html',
        text: (request: RecordedRequest) => {
          const body = JSON.parse(String(request.body)) as { format: string };
          exportFormats.push(body.format);
          return body.format === 'html'
            ? '<!doctype html><html><body><svg></svg></body></html>'
            : diagramResultFixture.svg;
        },
      },
    ]);
    const { user } = renderWithProviders(<DiagramPanel />, { route: '/tools' });
    expect(
      await screen.findByRole('heading', { name: 'Turn an outline into a diagram' }),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText('Diagram title'), 'Launch plan');
    await user.click(screen.getByLabelText('Outline'));
    await user.paste('Idea -> Build');
    await user.selectOptions(screen.getByLabelText('Diagram style'), 'dark');
    await user.click(screen.getByRole('button', { name: 'Render diagram' }));

    const result = await screen.findByLabelText('Diagram result');
    expect(renderBody).toEqual({ title: 'Launch plan', outline: 'Idea -> Build', style: 'dark' });
    expect(within(result).getByText('Local diagram')).toBeInTheDocument();
    expect(within(result).getByText(diagramResultFixture.note)).toBeInTheDocument();
    expect(within(result).getByText(/2 node\(s\) - 1 connection\(s\) - Dark/)).toBeInTheDocument();
    const preview = within(result).getByLabelText('Diagram preview');
    expect(preview.querySelector('svg')).not.toBeNull();
    expect(preview.textContent).toContain('Idea');
    expect(preview.textContent).toContain('Build');

    await user.click(within(result).getByRole('button', { name: 'Download SVG' }));
    await waitFor(() => expect(exportFormats).toContain('svg'));
    expect(URL.createObjectURL).toHaveBeenCalled();

    await user.click(within(result).getByRole('button', { name: 'Download HTML' }));
    await waitFor(() => expect(exportFormats).toContain('html'));
  });
});

describe('Wave 3 vector panel', () => {
  it('makes a template SVG badge and downloads it', async () => {
    let submitted: Record<string, unknown> | null = null;
    fetchMock = installFetchMock([
      {
        method: 'POST',
        path: '/api/vector/render',
        body: (request: RecordedRequest) => {
          submitted = JSON.parse(String(request.body)) as Record<string, unknown>;
          return { ...vectorResultFixture, prompt: 'cozy lantern', style: 'badge', palette: 'sunset' };
        },
      },
    ]);
    const { user } = renderWithProviders(<VectorPanel />, { route: '/tools' });
    expect(
      await screen.findByRole('heading', { name: 'Make a vector badge or icon' }),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText('Vector prompt'), 'cozy lantern');
    await user.selectOptions(screen.getByLabelText('Vector style'), 'badge');
    await user.selectOptions(screen.getByLabelText('Colour palette'), 'sunset');
    await user.click(screen.getByRole('button', { name: 'Make vector SVG' }));

    const result = await screen.findByLabelText('Vector result');
    expect(submitted).toEqual({ prompt: 'cozy lantern', style: 'badge', palette: 'sunset' });
    expect(within(result).getByText('Local vector SVG')).toBeInTheDocument();
    expect(within(result).getByText(vectorResultFixture.note)).toBeInTheDocument();
    expect(within(result).getByText(/Icon: lantern - badge - Sunset - 240px/)).toBeInTheDocument();
    const preview = within(result).getByLabelText('Vector preview');
    expect(preview.querySelector('svg')).not.toBeNull();
    await user.click(within(result).getByRole('button', { name: 'Download SVG' }));
    expect(URL.createObjectURL).toHaveBeenCalled();
  });
});

describe('Wave 3 mix/master panel', () => {
  it('normalises audio locally and shows the player and download link', async () => {
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/mix-master/presets', body: mixInfoFixture },
      {
        method: 'POST',
        path: '/api/mix-master/clips',
        status: 201,
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return mixRecordFixture;
        },
      },
    ]);
    const { user } = renderWithProviders(<MixMasterPanel />, { route: '/tools' });
    expect(await screen.findByRole('heading', { name: 'Master audio locally' })).toBeInTheDocument();
    expect(await screen.findByText(mixInfoFixture.note)).toBeInTheDocument();
    await user.upload(
      screen.getByLabelText('Audio file to master'),
      new File(['RIFFfake-wav'], 'tone.wav', { type: 'audio/wav' }),
    );
    await user.selectOptions(screen.getByLabelText('Mastering preset'), 'podcast');
    await user.click(screen.getByRole('button', { name: 'Normalize audio' }));

    const result = await screen.findByLabelText('Mix master result');
    expect(submitted).not.toBeNull();
    expect(submitted!.get('preset')).toBe('podcast');
    expect((submitted!.get('audio') as File).name).toBe('tone.wav');
    expect(within(result).getByText('Local audio master')).toBeInTheDocument();
    expect(within(result).getByLabelText('Mastered audio')).toHaveAttribute(
      'src',
      '/api/mix-master/clips/mix-1',
    );
    expect(within(result).getByText('Measured output peak: -1.5 dB')).toBeInTheDocument();
    expect(within(result).getByText(mixRecordFixture.note)).toBeInTheDocument();
    expect(
      within(result).getByRole('link', { name: 'Download mastered WAV' }),
    ).toHaveAttribute('href', '/api/mix-master/clips/mix-1/download');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('disables normalising with an honest note when ffmpeg is unavailable', async () => {
    fetchMock = installFetchMock([
      {
        path: '/api/mix-master/presets',
        body: {
          ...mixInfoFixture,
          ffmpeg_available: false,
          note: 'Local ffmpeg was not found, so Mix/Master is disabled and no fake master is produced.',
        },
      },
    ]);
    const { user } = renderWithProviders(<MixMasterPanel />, { route: '/tools' });
    expect(await screen.findByText('Needs local ffmpeg')).toBeInTheDocument();
    expect(
      await screen.findByText(/Local ffmpeg was not found, so Mix\/Master is disabled/),
    ).toBeInTheDocument();
    await user.upload(
      screen.getByLabelText('Audio file to master'),
      new File(['RIFFfake-wav'], 'tone.wav', { type: 'audio/wav' }),
    );
    expect(screen.getByRole('button', { name: 'Normalize audio' })).toBeDisabled();
    expect(fetchMock.calls.some((call) => call.method === 'POST')).toBe(false);
  });
});

describe('Wave 3 tools page cards and panels', () => {
  it('exposes diagram, vector and mix/master cards and mounted panels', () => {
    fetchMock = installFetchMock([
      { path: '/api/diagram/presets', body: diagramPresetsFixture },
      { path: '/api/mix-master/presets', body: mixInfoFixture },
    ]);
    renderWithProviders(<OtherToolsView />, { route: '/tools' });
    expect(screen.getByRole('link', { name: 'Open Diagram' })).toHaveAttribute(
      'href',
      '#tool-diagram',
    );
    expect(screen.getByRole('link', { name: 'Open Vector' })).toHaveAttribute('href', '#tool-vector');
    expect(screen.getByRole('link', { name: 'Open Mix / Master' })).toHaveAttribute(
      'href',
      '#tool-mix-master',
    );
    expect(screen.getByRole('heading', { name: 'Diagram, vector and audio mastering' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Diagram' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Vector' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Mix and master' })).toBeInTheDocument();
  });
});

describe('Wave 3 studio integrations', () => {
  it('adds a Diagram tab in Imagine Studio using the same local API', async () => {
    fetchMock = installFetchMock([
      {
        path: '/api/imagine/styles',
        body: {
          styles: [{ id: 'portrait', title: 'Portrait' }],
          aspects: [{ id: '1:1', width: 768, height: 768 }],
          label: 'AI-generated',
          local_only: true,
          worker: {
            worker_configured: false,
            worker_local: false,
            worker_image_available: false,
            worker_model: '',
            worker_error: null,
          },
          note: 'Imagine runs only on this machine.',
        },
      },
      { path: '/api/imagine/images', body: { images: [] } },
      { path: '/api/diagram/presets', body: diagramPresetsFixture },
      { method: 'POST', path: '/api/diagram/render', body: diagramResultFixture },
    ]);
    const { user } = renderWithProviders(<ImagineStudio />, { route: '/imagine' });
    expect(
      await screen.findByRole('heading', { name: 'Picture your character anywhere.' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Diagram' }));
    expect(screen.getByRole('tab', { name: 'Diagram' })).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.getByRole('heading', { name: 'Turn an outline into a diagram' }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Imagine result')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Diagram title'), 'Launch plan');
    await user.click(screen.getByLabelText('Outline'));
    await user.paste('Idea -> Build');
    await user.click(screen.getByRole('button', { name: 'Render diagram' }));
    const result = await screen.findByLabelText('Diagram result');
    expect(within(result).getByText('Local diagram')).toBeInTheDocument();
    expect(within(result).getByLabelText('Diagram preview').querySelector('svg')).not.toBeNull();
  });

  it('adds a compact vector badge tool inside Lookbook Studio', async () => {
    let submitted: Record<string, unknown> | null = null;
    fetchMock = installFetchMock([
      { path: '/api/lookbook/projects', body: { projects: [] } },
      {
        method: 'POST',
        path: '/api/vector/render',
        body: (request: RecordedRequest) => {
          submitted = JSON.parse(String(request.body)) as Record<string, unknown>;
          return vectorResultFixture;
        },
      },
    ]);
    const { user } = renderWithProviders(<LookbookStudio />, { route: '/studios/lookbook' });
    expect(await screen.findByRole('heading', { name: 'Build an editorial lookbook' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Vector' })).not.toBeInTheDocument();
    await user.click(screen.getByText('Make a vector badge/icon'));
    expect(await screen.findByRole('region', { name: 'Vector' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Vector prompt'), 'cozy lantern');
    await user.click(screen.getByRole('button', { name: 'Make vector SVG' }));
    const result = await screen.findByLabelText('Vector result');
    expect(submitted).toEqual({ prompt: 'cozy lantern', style: 'badge', palette: 'calm' });
    expect(within(result).getByText('Local vector SVG')).toBeInTheDocument();
    expect(within(result).getByLabelText('Vector preview').querySelector('svg')).not.toBeNull();
    expect(fetchMock.calls.some((call) => call.url.startsWith('/api/vector/icons'))).toBe(false);
  });

  it('adds Mix/Master audio to Podcast Studio without auto-loading presets', async () => {
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/podcast/episodes', body: { episodes: [] } },
      {
        method: 'POST',
        path: '/api/mix-master/clips',
        status: 201,
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return mixRecordFixture;
        },
      },
    ]);
    const { user } = renderWithProviders(<PodcastStudio />, { route: '/studios/podcast' });
    expect(
      await screen.findByRole('heading', { name: 'Record an interview with a persona host' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Mix and master' })).not.toBeInTheDocument();
    await user.click(screen.getByText('Mix and master audio'));
    const panel = await screen.findByRole('region', { name: 'Mix and master' });
    await user.upload(
      within(panel).getByLabelText('Audio file to master'),
      new File(['RIFFfake-wav'], 'episode.wav', { type: 'audio/wav' }),
    );
    await user.click(within(panel).getByRole('button', { name: 'Normalize audio' }));
    expect(await within(panel).findByLabelText('Mix master result')).toBeInTheDocument();
    expect(submitted!.get('preset')).toBe('podcast');
    expect((submitted!.get('audio') as File).name).toBe('episode.wav');
    expect(fetchMock.calls.some((call) => call.url === '/api/mix-master/presets')).toBe(false);
  });

  it('adds Mix/Master audio to Music Video Studio', async () => {
    fetchMock = installFetchMock([
      { path: '/api/music-video/presets', body: { styles: [{ id: 'neon', title: 'Neon' }], motions: [{ id: 'still', title: 'Still' }], label: 'AI-generated', local_only: true, note: 'Local only.' } },
      { path: '/api/music-video/projects', body: { projects: [] } },
      { path: '/api/sing/songs', body: { songs: [] } },
      { path: '/api/sound/clips', body: { clips: [] } },
    ]);
    const { user } = renderWithProviders(<MusicVideoStudio />, { route: '/studios/music-video' });
    expect(await screen.findByRole('heading', { name: 'Turn a song into a scene board' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Mix and master' })).not.toBeInTheDocument();
    await user.click(screen.getByText('Mix and master audio'));
    expect(await screen.findByRole('region', { name: 'Mix and master' })).toBeInTheDocument();
    expect(fetchMock.calls.some((call) => call.url === '/api/mix-master/presets')).toBe(false);
  });
});
