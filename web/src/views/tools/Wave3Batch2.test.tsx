import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { ImagineStudio } from '../imagine/ImagineStudio';
import { DocumentaryStudio } from '../studios/DocumentaryStudio';
import { LookbookStudio } from '../studios/LookbookStudio';
import { OtherToolsView } from '../studios/OtherToolsView';
import { ShortsStudio } from '../studios/ShortsStudio';
import { ErasePanel } from './ErasePanel';
import { RelightPanel } from './RelightPanel';
import { SensePanel } from './SensePanel';
import { SketchPanel } from './SketchPanel';
import { VoiceDesignPanel } from './VoiceDesignPanel';

let fetchMock: FetchMock | null = null;

beforeEach(() => {
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:wave3-batch2'),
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

const sketchInfoFixture = {
  label: 'Sketch preview only',
  local_only: true,
  worker_required: true,
  available: false,
  preview_available: true,
  needs_local_sketch_worker: true,
  worker: {},
  note: 'Sketch preview only; generated image needs local sketch/ControlNet worker',
  render_note:
    'Sketch-conditioned image generation needs local sketch/ControlNet worker; no fake generated image was produced.',
};

const sketchPreviewFixture = {
  id: 'skp-1',
  filename: 'drawing.png',
  source_width: 120,
  source_height: 90,
  width: 120,
  height: 90,
  bytes: 2048,
  format: 'png',
  preview_url: '/api/sketch/previews/skp-1',
  download_url: '/api/sketch/previews/skp-1/download',
  label: 'Sketch preview only',
  note: 'Sketch preview only; generated image needs local sketch/ControlNet worker',
  local_only: true,
  created_at: NOW,
};

const relightPresetsFixture = {
  presets: [
    { id: 'warm', title: 'Warm', description: 'Gentle amber warmth with a soft lift.' },
    { id: 'cool', title: 'Cool', description: 'Clean blue-hour coolness with a light contrast lift.' },
    { id: 'golden', title: 'Golden hour', description: 'Richer golden sunlight with warmer highlights.' },
    { id: 'soft-studio', title: 'Soft studio', description: 'Bright, even studio light with lower contrast.' },
    { id: 'noir', title: 'Noir', description: 'Black-and-white with stronger contrast.' },
  ],
  label: 'Local relight (basic grade)',
  local_only: true,
  worker_required: false,
  available: true,
  optional_engine: 'IC-Light/SwitchLight (optional, not enabled)',
  note: 'Pillow colour grade; real relighting needs local IC-Light/SwitchLight worker',
};

const relightRecordFixture = {
  id: 'rlt-1',
  preset: 'noir',
  preset_title: 'Noir',
  filename: 'portrait.png',
  source_width: 64,
  source_height: 48,
  width: 64,
  height: 48,
  bytes: 4096,
  format: 'png',
  image_url: '/api/relight/images/rlt-1',
  download_url: '/api/relight/images/rlt-1/download',
  label: 'Local relight (basic grade)',
  note: 'Pillow colour grade; real relighting needs local IC-Light/SwitchLight worker',
  local_only: true,
  created_at: NOW,
};

const voiceDesignInfoFixture = {
  presets: [
    {
      id: 'calm-narrator',
      name: 'Calm narrator',
      description: 'Relaxed, even storyteller with gentle pacing.',
      voice_id: 'serena',
      default_direction: 'calm',
    },
    {
      id: 'warm-storyteller',
      name: 'Warm storyteller',
      description: 'Close, friendly voice for cosy stories and memoirs.',
      voice_id: 'vivian',
      default_direction: 'warm',
    },
    {
      id: 'bright-host',
      name: 'Bright host',
      description: 'Upbeat, clear presenter for promos and explainers.',
      voice_id: 'aiden',
      default_direction: 'excited',
    },
    {
      id: 'deep-documentary',
      name: 'Deep documentary',
      description: 'Measured, steady narrator for documentaries.',
      voice_id: 'ryan',
      default_direction: 'calm',
    },
  ],
  directions: [
    { id: 'calm', title: 'Calm', description: 'Steady, relaxed pacing and soft delivery.' },
    { id: 'warm', title: 'Warm', description: 'Friendly, close and reassuring.' },
    { id: 'excited', title: 'Excited', description: 'Bright, energetic and quick.' },
    { id: 'whisper', title: 'Whisper', description: 'Hushed, intimate and quiet.' },
    { id: 'dramatic', title: 'Dramatic', description: 'Slower with deliberate pauses and weight.' },
  ],
  label: 'Local voice design (default TTS)',
  local_only: true,
  worker_required: false,
  available: true,
  model_weights_required: false,
  direction_applied: false,
  direction_note: 'direction not applied by local TTS; needs local directed-TTS model',
  note: 'Saved voice designs are stored locally and need no model weights; per-line acting/direction falls back to the default TTS with direction ignored when a directed-TTS model is absent.',
};

const savedVoiceFixture = {
  id: 'vd-1',
  name: 'Bedtime narrator',
  preset: 'warm-storyteller',
  preset_title: 'Warm storyteller',
  voice_id: 'vivian',
  direction: 'whisper',
  direction_title: 'Whisper',
  description: 'Warm storyteller',
  label: 'Saved local voice design',
  note: 'Stored locally with no model weights needed.',
  created_at: NOW,
};

const voiceRenderFixture = {
  id: 'vdr-1',
  text: 'Once upon a time.',
  preset: 'warm-storyteller',
  preset_title: 'Warm storyteller',
  voice_id: 'vivian',
  direction: 'whisper',
  direction_title: 'Whisper',
  direction_applied: false,
  voice_design_id: 'vd-1',
  voice_design_name: 'Bedtime narrator',
  language: 'en',
  bytes: 16044,
  format: 'wav',
  audio_url: '/api/voice-design/renders/vdr-1',
  download_url: '/api/voice-design/renders/vdr-1/download',
  label: 'Local voice design (default TTS)',
  note: "Rendered locally with TTS voice 'vivian'; direction not applied by local TTS; needs local directed-TTS model. No cloud service is called.",
  created_at: NOW,
};

const senseResultFixture = {
  label: 'Basic transcript heuristics',
  method: 'basic transcript heuristics',
  note: 'No audio/face model; needs local emotion/prosody worker for real signals',
  local_only: true,
  worker_required: false,
  audio_model_used: false,
  text: 'This is a clear and good plan.',
  word_count: 12,
  unique_word_count: 9,
  sentence_count: 2,
  filler_count: 1,
  filler_ratio: 0.0833,
  fillers: [{ word: 'um', count: 1 }],
  duration_s: 30,
  words_per_minute: 150,
  pace_label: 'steady',
  tone: 'positive',
  tone_label: 'positive',
  positive_words: ['clear', 'good'],
  negative_words: [],
  tone_detail: {
    label: 'positive',
    positive: 2,
    negative: 0,
    positive_words: ['clear', 'good'],
    negative_words: [],
  },
  engagement_score: 78,
  engagement_band: 'strong',
};

describe('Wave 3 batch 2 SketchPanel', () => {
  it('cleans a sketch preview locally and disables generation honestly without a worker', async () => {
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/sketch/info', body: sketchInfoFixture },
      {
        method: 'POST',
        path: '/api/sketch/preview',
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return sketchPreviewFixture;
        },
      },
    ]);
    const { user } = renderWithProviders(<SketchPanel />, { route: '/tools' });
    expect(
      await screen.findByRole('heading', { name: 'Turn a sketch into a clean lineart preview' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Needs local sketch/ControlNet worker')).toBeInTheDocument();
    await user.upload(
      screen.getByLabelText('Sketch image'),
      new File(['fake-png'], 'drawing.png', { type: 'image/png' }),
    );
    await user.click(screen.getByRole('button', { name: 'Clean sketch preview' }));
    const result = await screen.findByLabelText('Sketch preview result');
    expect(submitted).not.toBeNull();
    expect((submitted!.get('image') as File).name).toBe('drawing.png');
    expect(within(result).getByText('Sketch preview only')).toBeInTheDocument();
    expect(within(result).getByText(sketchPreviewFixture.note)).toBeInTheDocument();
    const preview = within(result).getByAltText('Sketch lineart preview');
    expect(preview).toHaveAttribute('src', '/api/sketch/previews/skp-1');
    expect(within(result).getByRole('link', { name: 'Download lineart PNG' })).toHaveAttribute(
      'href',
      '/api/sketch/previews/skp-1/download',
    );
    await user.type(screen.getByLabelText('Sketch prompt'), 'a lantern cabin');
    expect(screen.getByRole('button', { name: 'Generate from sketch' })).toBeDisabled();
    expect(fetchMock.calls.some((call) => call.url === '/api/sketch/render')).toBe(false);
  });

  it('shows the honest backend error when generation is requested with the worker enabled', async () => {
    let renderBody: FormData | null = null;
    const errorDetail =
      'Sketch-conditioned image generation needs local sketch/ControlNet worker; no fake generated image was produced.';
    fetchMock = installFetchMock([
      {
        path: '/api/sketch/info',
        body: { ...sketchInfoFixture, available: true, needs_local_sketch_worker: false },
      },
      {
        method: 'POST',
        path: '/api/sketch/render',
        status: 422,
        body: (request: RecordedRequest) => {
          renderBody = request.body as FormData;
          return { detail: errorDetail };
        },
      },
    ]);
    const { user } = renderWithProviders(<SketchPanel />, { route: '/tools' });
    await screen.findByText(sketchInfoFixture.note);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Generate from sketch' })).toBeDisabled());
    await user.upload(
      screen.getByLabelText('Sketch image'),
      new File(['fake-png'], 'drawing.png', { type: 'image/png' }),
    );
    await user.type(screen.getByLabelText('Sketch prompt'), 'a lantern cabin');
    const generate = screen.getByRole('button', { name: 'Generate from sketch' });
    await waitFor(() => expect(generate).toBeEnabled());
    await user.click(generate);
    expect(await screen.findByRole('alert')).toHaveTextContent(errorDetail);
    expect(renderBody).not.toBeNull();
    expect((renderBody!.get('sketch') as File).name).toBe('drawing.png');
    expect(renderBody!.get('prompt')).toBe('a lantern cabin');
  });
});

describe('Wave 3 batch 2 ErasePanel', () => {
  it('shows honest 422 errors for image and video erase without a worker', async () => {
    let imageBody: FormData | null = null;
    let videoBody: FormData | null = null;
    const imageDetail =
      'Object removal needs local inpaint/removal worker (LaMa/ProPainter); no fake erased image was produced.';
    const videoDetail =
      'Video object removal needs local inpaint/removal worker (LaMa/ProPainter); no fake erased video was produced.';
    fetchMock = installFetchMock([
      {
        method: 'POST',
        path: '/api/erase/images',
        status: 422,
        body: (request: RecordedRequest) => {
          imageBody = request.body as FormData;
          return { detail: imageDetail };
        },
      },
      {
        method: 'POST',
        path: '/api/erase/videos',
        status: 422,
        body: (request: RecordedRequest) => {
          videoBody = request.body as FormData;
          return { detail: videoDetail };
        },
      },
    ]);
    const { user } = renderWithProviders(<ErasePanel />, { route: '/tools' });
    expect(
      await screen.findByRole('heading', { name: 'Remove an object from an image or video' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      /needs local inpaint\/removal worker \(LaMa\/ProPainter\)/,
    );
    await user.upload(
      screen.getByLabelText('Media to erase'),
      new File(['fake-png'], 'photo.png', { type: 'image/png' }),
    );
    await user.click(screen.getByRole('button', { name: 'Erase object' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(imageDetail);
    expect(imageBody).not.toBeNull();
    expect((imageBody!.get('image') as File).name).toBe('photo.png');

    await user.upload(
      screen.getByLabelText('Media to erase'),
      new File(['fake-mp4'], 'clip.mp4', { type: 'video/mp4' }),
    );
    await user.click(screen.getByRole('button', { name: 'Erase object' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(videoDetail);
    expect(videoBody).not.toBeNull();
    expect((videoBody!.get('video') as File).name).toBe('clip.mp4');
  });
});

describe('Wave 3 batch 2 RelightPanel', () => {
  it('applies a local Pillow colour grade and shows preview and download', async () => {
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/relight/presets', body: relightPresetsFixture },
      {
        method: 'POST',
        path: '/api/relight/images',
        status: 201,
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return relightRecordFixture;
        },
      },
    ]);
    const { user } = renderWithProviders(<RelightPanel />, { route: '/tools' });
    expect(await screen.findByRole('heading', { name: 'Relight a photo locally' })).toBeInTheDocument();
    expect(await screen.findByText(relightPresetsFixture.note)).toBeInTheDocument();
    await user.upload(
      screen.getByLabelText('Image to relight'),
      new File(['fake-png'], 'portrait.png', { type: 'image/png' }),
    );
    await user.selectOptions(screen.getByLabelText('Relight preset'), 'noir');
    await user.click(screen.getByRole('button', { name: 'Apply local relight' }));
    const result = await screen.findByLabelText('Relight result');
    expect(submitted).not.toBeNull();
    expect(submitted!.get('preset')).toBe('noir');
    expect((submitted!.get('image') as File).name).toBe('portrait.png');
    expect(within(result).getByText('Local relight (basic grade)')).toBeInTheDocument();
    expect(within(result).getByText(relightRecordFixture.note)).toBeInTheDocument();
    expect(within(result).getByAltText('Relit image')).toHaveAttribute(
      'src',
      '/api/relight/images/rlt-1',
    );
    expect(within(result).getByRole('link', { name: 'Download PNG' })).toHaveAttribute(
      'href',
      '/api/relight/images/rlt-1/download',
    );
  });
});

describe('Wave 3 batch 2 VoiceDesignPanel', () => {
  it('saves a local voice design and renders local TTS audio with an honest direction note', async () => {
    let createdBody: Record<string, unknown> | null = null;
    let renderBody: Record<string, unknown> | null = null;
    fetchMock = installFetchMock([
      { path: '/api/voice-design/info', body: voiceDesignInfoFixture },
      { path: '/api/voice-design/voices', body: { voices: [] } },
      {
        method: 'POST',
        path: '/api/voice-design/voices',
        status: 201,
        body: (request: RecordedRequest) => {
          createdBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return savedVoiceFixture;
        },
      },
      {
        method: 'POST',
        path: '/api/voice-design/render',
        body: (request: RecordedRequest) => {
          renderBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return voiceRenderFixture;
        },
      },
    ]);
    const { user } = renderWithProviders(<VoiceDesignPanel />, { route: '/tools' });
    expect(
      await screen.findByRole('heading', { name: 'Design a voice and direct a line' }),
    ).toBeInTheDocument();
    expect(await screen.findByText(voiceDesignInfoFixture.note)).toBeInTheDocument();
    expect(
      screen.getByText(/direction not applied by local TTS; needs local directed-TTS model/),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText('Voice design name'), 'Bedtime narrator');
    await user.selectOptions(screen.getByLabelText('Voice preset'), 'warm-storyteller');
    await user.selectOptions(screen.getByLabelText('Delivery direction'), 'whisper');
    await user.click(screen.getByRole('button', { name: 'Save voice design' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Saved voice design')).toHaveValue(savedVoiceFixture.id),
    );
    expect(createdBody).toEqual({
      name: 'Bedtime narrator',
      preset: 'warm-storyteller',
      direction: 'whisper',
    });
    await user.type(screen.getByLabelText('Text to speak'), 'Once upon a time.');
    await user.click(screen.getByRole('button', { name: 'Render voice' }));
    const result = await screen.findByLabelText('Voice design result');
    expect(renderBody).toEqual({
      text: 'Once upon a time.',
      voice_design_id: savedVoiceFixture.id,
      direction: 'whisper',
    });
    expect(within(result).getByLabelText('Voice design audio')).toHaveAttribute(
      'src',
      '/api/voice-design/renders/vdr-1',
    );
    expect(within(result).getByText('Local voice design (default TTS)')).toBeInTheDocument();
    expect(within(result).getByText(voiceRenderFixture.note)).toBeInTheDocument();
    expect(within(result).getByRole('link', { name: 'Download WAV' })).toHaveAttribute(
      'href',
      '/api/voice-design/renders/vdr-1/download',
    );
  });
});

describe('Wave 3 batch 2 SensePanel', () => {
  it('analyzes transcript heuristics locally with explicit basic label and note', async () => {
    let submitted: Record<string, unknown> | null = null;
    fetchMock = installFetchMock([
      {
        method: 'POST',
        path: '/api/sense/analyze',
        body: (request: RecordedRequest) => {
          submitted = JSON.parse(String(request.body)) as Record<string, unknown>;
          return senseResultFixture;
        },
      },
    ]);
    const { user } = renderWithProviders(<SensePanel />, { route: '/tools' });
    expect(await screen.findByRole('heading', { name: 'Check transcript heuristics' })).toBeInTheDocument();
    await user.type(
      screen.getByLabelText('Transcript to analyze'),
      'Um, this is a clear and good plan.',
    );
    await user.type(screen.getByLabelText('Duration (seconds)'), '30');
    await user.click(screen.getByRole('button', { name: 'Analyze transcript' }));
    const result = await screen.findByLabelText('Sense result');
    expect(submitted).toEqual({ text: 'Um, this is a clear and good plan.', duration_s: 30 });
    expect(within(result).getByText('Basic transcript heuristics')).toBeInTheDocument();
    expect(within(result).getByText(senseResultFixture.note)).toBeInTheDocument();
    expect(within(result).getByText('Words: 12')).toBeInTheDocument();
    expect(within(result).getByText(/Tone: positive/)).toBeInTheDocument();
    expect(within(result).getByText('Engagement score: 78/100 (strong)')).toBeInTheDocument();
    expect(within(result).getByText(/Pace: 150 words\/min \(steady\)/)).toBeInTheDocument();
  });
});

describe('Wave 3 batch 2 tools page and studio hooks', () => {
  it('exposes batch 2 cards and mounted panels on the tools page', async () => {
    fetchMock = installFetchMock([
      { path: '/api/diagram/presets', body: { presets: [{ id: 'calm', title: 'Calm' }], styles: [{ id: 'calm', title: 'Calm' }], default: 'calm', kinds: ['flowchart'], formats: ['svg'], label: 'Local diagram', local_only: true, worker_required: false, note: 'Local.' } },
      { path: '/api/mix-master/presets', body: { presets: [], ffmpeg_available: false, label: 'Local audio master', local_only: true, worker_required: false, note: 'No ffmpeg.' } },
      { path: '/api/sketch/info', body: sketchInfoFixture },
      { path: '/api/relight/presets', body: relightPresetsFixture },
      { path: '/api/voice-design/info', body: voiceDesignInfoFixture },
      { path: '/api/voice-design/voices', body: { voices: [] } },
    ]);
    renderWithProviders(<OtherToolsView />, { route: '/tools' });
    expect(screen.getByRole('link', { name: 'Open Sketch to lineart preview' })).toHaveAttribute(
      'href',
      '#tool-sketch',
    );
    expect(screen.getByRole('link', { name: 'Open Remove objects' })).toHaveAttribute(
      'href',
      '#tool-erase',
    );
    expect(screen.getByRole('link', { name: 'Open Relight a photo' })).toHaveAttribute(
      'href',
      '#tool-relight',
    );
    expect(screen.getByRole('link', { name: 'Open Design a voice and direction' })).toHaveAttribute(
      'href',
      '#tool-voice-design',
    );
    expect(screen.getByRole('link', { name: 'Open Check transcript heuristics' })).toHaveAttribute(
      'href',
      '#tool-sense',
    );
    expect(
      screen.getByRole('heading', { name: 'Sketch, erase, relight, voice design and sense' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Sketch' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Erase' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Relight' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Voice design' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Sense' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(relightPresetsFixture.note)).toBeInTheDocument());
  });

  it('adds Sketch and Remove tabs inside Imagine Studio', async () => {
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
      { path: '/api/sketch/info', body: sketchInfoFixture },
    ]);
    const { user } = renderWithProviders(<ImagineStudio />, { route: '/imagine' });
    expect(
      await screen.findByRole('heading', { name: 'Picture your character anywhere.' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Sketch' }));
    expect(screen.getByRole('tab', { name: 'Sketch' })).toHaveAttribute('aria-selected', 'true');
    expect(
      await screen.findByRole('heading', { name: 'Turn a sketch into a clean lineart preview' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Sketch' })).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Remove' }));
    expect(
      await screen.findByRole('heading', { name: 'Remove an object from an image or video' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Erase' })).toBeInTheDocument();
  });

  it('adds a compact Relight card in Lookbook Studio', async () => {
    fetchMock = installFetchMock([
      { path: '/api/lookbook/projects', body: { projects: [] } },
      { path: '/api/relight/presets', body: relightPresetsFixture },
    ]);
    const { user } = renderWithProviders(<LookbookStudio />, { route: '/studios/lookbook' });
    expect(await screen.findByRole('heading', { name: 'Build an editorial lookbook' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Relight' })).not.toBeInTheDocument();
    await user.click(screen.getByText('Relight a look image'));
    expect(await screen.findByRole('region', { name: 'Relight' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Relight a photo locally' })).toBeInTheDocument();
  });

  it('adds compact Erase notes and actions in Shorts and Documentary studios', async () => {
    fetchMock = installFetchMock([
      {
        path: '/api/shorts/info',
        body: {
          ffmpeg_available: false,
          media_types: ['video/mp4'],
          note: 'Local Shorts Studio.',
        },
      },
      { path: '/api/shorts/projects', body: { projects: [] } },
    ]);
    const shorts = renderWithProviders(<ShortsStudio />, { route: '/studios/shorts' });
    expect(await screen.findByText('Remove an object from a clip')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Erase' })).toBeInTheDocument();
    shorts.unmount();
    fetchMock.restore();

    fetchMock = installFetchMock([{ path: '/api/documentary/projects', body: { projects: [] } }]);
    renderWithProviders(<DocumentaryStudio />, { route: '/studios/documentary' });
    expect(await screen.findByText('Remove an object from a still or clip')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Erase' })).toBeInTheDocument();
  });
});
