import { afterEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { CaptureTourPanel } from '../tools/CaptureTourPanel';
import { DressTryOnPanel } from '../tools/DressTryOnPanel';
import { GestureClipPanel } from '../tools/GestureClipPanel';
import { MirrorMotionPanel } from '../tools/MirrorMotionPanel';
import { RestyleClipPanel } from '../tools/RestyleClipPanel';
import { DocumentaryStudio } from './DocumentaryStudio';
import { LanguageStudio } from './LanguageStudio';
import { LiveShowStudio } from './LiveShowStudio';
import { OtherToolsView } from './OtherToolsView';
import { ShortsStudio } from './ShortsStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const voicesRoute = {
  path: '/api/voices',
  body: {
    voices: [{ id: 'default', name: 'Default voice', languages: ['en'], clone: false }],
    default_voice: 'default',
  },
};

const mirrorInfo = {
  label: 'Local frame-difference motion check',
  local_only: true,
  upload_images: true,
  upload_videos: true,
  tracking_available: false,
  note: 'Mirror samples frames locally and compares simple frame differences; real-time face/hand tracking needs a local MediaPipe/worker.',
};

const gestureUnavailable = {
  label: 'Worker-gated gesture clips',
  local_only: true,
  available: false,
  needs_local_gesture_worker: true,
  note: 'Gesture clip generation needs local gesture worker with an installed gesture model. No fake body motion is produced when it is unavailable.',
};

const dressUnavailable = {
  label: 'Worker-gated virtual try-on',
  local_only: true,
  available: false,
  needs_local_tryon_worker: true,
  note: 'Dress try-on needs local try-on worker. No fake try-on is produced and no records are created when it is unavailable.',
};

const captureInfo = {
  max_photos: 6,
  label: '360 photo tour fallback',
  local_only: true,
  photo_tour_fallback: true,
  reconstruction_available: false,
  note: '360 photo tour fallback, not 3D reconstruction. Built from up to 6 still photos with simple slideshow navigation.',
};

const restyleInfo = {
  presets: [
    { id: 'warm', title: 'Warm', description: 'Gentle golden warmth.' },
    { id: 'cool', title: 'Cool', description: 'Cooler blue tones.' },
    { id: 'noir', title: 'Noir', description: 'Black-and-white with stronger contrast.' },
  ],
  ffmpeg_available: true,
  label: 'Local colour filter (not AI model restyle)',
  local_only: true,
  ai_generated: false,
  note: 'Simple local ffmpeg colour filter presets (warm, cool, noir) - not an AI video restyle or model-generated output.',
};

describe('Wave 2 batch 5 tools', () => {
  it('analyzes a media file in the Mirror motion check panel', async () => {
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/mirror/info', body: mirrorInfo },
      {
        method: 'POST',
        path: '/api/mirror/analyze',
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return {
            id: 'mir-1',
            kind: 'video',
            filename: 'walk.mp4',
            size_bytes: 1234,
            width: 640,
            height: 360,
            frames_sampled: 3,
            motion_score: 42,
            motion_level: 'strong',
            motion_regions: [[100, 40, 220, 180]],
            pairs: [],
            label: 'Local frame-difference motion check',
            note: 'Simple frame-difference motion score and changed-pixel bounding boxes between sampled frames. Real-time face/hand tracking needs a local MediaPipe/worker and is not performed here.',
            created_at: NOW,
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<MirrorMotionPanel />, { route: '/tools' });
    expect(screen.getByRole('heading', { name: 'Mirror motion check' })).toBeInTheDocument();
    await user.upload(
      screen.getByLabelText('Video or image'),
      new File(['fake-video'], 'walk.mp4', { type: 'video/mp4' }),
    );
    await user.click(screen.getByRole('button', { name: 'Analyze motion' }));
    const result = await screen.findByLabelText('Mirror analysis result');
    expect(within(result).getByText('walk.mp4')).toBeInTheDocument();
    expect(within(result).getByText(/Motion score: 42\/100/)).toBeInTheDocument();
    expect(within(result).getByText(/strong/)).toBeInTheDocument();
    expect(within(result).getByText(/Changed region/)).toBeInTheDocument();
    expect(within(result).getByText(/Real-time face\/hand tracking needs a local MediaPipe\/worker/)).toBeInTheDocument();
    expect(submitted).not.toBeNull();
    expect((submitted!.get('file') as File).name).toBe('walk.mp4');
  });

  it('shows an honest disabled Gesture panel without a local gesture worker', async () => {
    fetchMock = installFetchMock([{ path: '/api/gesture/info', body: gestureUnavailable }]);
    renderWithProviders(<GestureClipPanel />, { route: '/tools' });
    expect(await screen.findByText('Needs local gesture worker')).toBeInTheDocument();
    expect(screen.getByText(/Disabled until a local gesture worker/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Generate gesture clip' })).toBeDisabled();
    expect(screen.getByLabelText('Person photo')).toBeDisabled();
  });

  it('creates a Capture photo tour space and lists its open page link', async () => {
    let submitted: FormData | null = null;
    const space = {
      id: 'cap-1',
      title: 'Garden walk',
      photo_count: 2,
      photos: [
        {
          order: 1,
          filename: 'front.png',
          stored_name: '1.jpg',
          photo_url: '/api/capture/spaces/cap-1/photos/1',
          bytes: 100,
        },
      ],
      label: '360 photo tour fallback',
      note: captureInfo.note,
      created_at: NOW,
      page_url: '/api/capture/spaces/cap-1/page',
    };
    fetchMock = installFetchMock([
      { path: '/api/capture/info', body: captureInfo },
      { path: '/api/capture/spaces', body: { spaces: [] } },
      {
        method: 'POST',
        path: '/api/capture/spaces',
        status: 201,
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return space;
        },
      },
    ]);
    const { user } = renderWithProviders(<CaptureTourPanel />, { route: '/tools' });
    expect(screen.getByRole('heading', { name: 'Photo tour spaces' })).toBeInTheDocument();
    expect(screen.getByText(/360 photo tour fallback, not 3D reconstruction/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Tour title'), 'Garden walk');
    await user.upload(screen.getByLabelText('Photos (up to 6)'), [
      new File(['a'], 'front.png', { type: 'image/png' }),
      new File(['b'], 'back.png', { type: 'image/png' }),
    ]);
    await user.click(screen.getByRole('button', { name: 'Create photo tour' }));
    const list = await screen.findByLabelText('Photo tour list');
    expect(within(list).getByText(/Garden walk/)).toBeInTheDocument();
    expect(within(list).getByText(/360 photo tour fallback plus optional reconstruction/)).toBeInTheDocument();
    expect(within(list).getByRole('link', { name: 'Open photo tour' })).toHaveAttribute(
      'href',
      '/api/capture/spaces/cap-1/page',
    );
    expect(submitted).not.toBeNull();
    expect((submitted!.get('title') as string)).toBe('Garden walk');
    expect(submitted!.getAll('photos')).toHaveLength(2);
  });

  it('applies a Restyle preset and shows the result video and download link', async () => {
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/restyle/presets', body: restyleInfo },
      {
        method: 'POST',
        path: '/api/restyle/clips',
        status: 201,
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return {
            id: 'rst-1',
            preset: 'noir',
            preset_title: 'Noir',
            filename: 'clip.mp4',
            bytes: 900,
            video_url: '/api/restyle/clips/rst-1',
            download_url: '/api/restyle/clips/rst-1?download=1',
            label: 'Local filter edit (not AI model restyle)',
            note: 'Simple local ffmpeg colour filter applied on this machine - not an AI video restyle; no cloud service is called.',
            created_at: NOW,
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<RestyleClipPanel />, { route: '/tools' });
    expect(screen.getByRole('heading', { name: 'Restyle clips with a local colour filter' })).toBeInTheDocument();
    await user.upload(
      screen.getByLabelText('Video clip'),
      new File(['fake-video'], 'clip.mp4', { type: 'video/mp4' }),
    );
    await user.selectOptions(screen.getByLabelText('Colour preset'), 'noir');
    await user.click(screen.getByRole('button', { name: 'Apply colour filter' }));
    const result = await screen.findByLabelText('Restyle clip result');
    expect(within(result).getByText('Noir')).toBeInTheDocument();
    expect(within(result).getByLabelText('Restyled clip')).toHaveAttribute(
      'src',
      '/api/restyle/clips/rst-1',
    );
    expect(within(result).getByRole('link', { name: 'Download MP4' })).toHaveAttribute(
      'href',
      '/api/restyle/clips/rst-1?download=1',
    );
    expect(within(result).getByText(/not an AI video restyle/)).toBeInTheDocument();
    expect(submitted).not.toBeNull();
    expect(submitted!.get('preset')).toBe('noir');
    expect((submitted!.get('file') as File).name).toBe('clip.mp4');
  });

  it('shows an honest disabled Dress panel without a local try-on worker', async () => {
    fetchMock = installFetchMock([{ path: '/api/dress/info', body: dressUnavailable }]);
    renderWithProviders(<DressTryOnPanel />, { route: '/tools' });
    expect(await screen.findByText('Needs local try-on worker')).toBeInTheDocument();
    expect(screen.getByText(/No fake try-on is produced and no record is created/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try on garment' })).toBeDisabled();
    expect(screen.getByLabelText('Person photo')).toBeDisabled();
    expect(screen.getByLabelText('Garment image')).toBeDisabled();
  });

  it('exposes all batch 5 tool cards and panels under /tools', async () => {
    fetchMock = installFetchMock([
      { path: '/api/mirror/info', body: mirrorInfo },
      { path: '/api/gesture/info', body: gestureUnavailable },
      { path: '/api/capture/info', body: captureInfo },
      { path: '/api/capture/spaces', body: { spaces: [] } },
      { path: '/api/restyle/presets', body: restyleInfo },
      { path: '/api/dress/info', body: dressUnavailable },
    ]);
    renderWithProviders(<OtherToolsView />, { route: '/tools' });
    expect(screen.getByRole('link', { name: 'Open Mirror motion check' })).toHaveAttribute(
      'href',
      '#tool-mirror',
    );
    expect(screen.getByRole('link', { name: 'Open Gesture clips' })).toHaveAttribute(
      'href',
      '#tool-gesture',
    );
    expect(screen.getByRole('link', { name: 'Open Photo tour spaces' })).toHaveAttribute(
      'href',
      '#tool-capture',
    );
    expect(screen.getByRole('link', { name: 'Open Restyle clips' })).toHaveAttribute(
      'href',
      '#tool-restyle',
    );
    expect(screen.getByRole('link', { name: 'Open Dress try-on' })).toHaveAttribute(
      'href',
      '#tool-dress',
    );
    expect(screen.getByRole('region', { name: 'Mirror motion check' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Gesture clips' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Capture photo tours' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Restyle clips' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Dress try-on' })).toBeInTheDocument();
    expect(await screen.findAllByText('Needs local gesture worker')).not.toHaveLength(0);
  });
});

describe('Wave 2 batch 5 Language Studio roleplay and spoken pronunciation', () => {
  const deck = {
    id: 'lng-1',
    title: 'Travel Spanish',
    language: 'es',
    language_title: 'Spanish',
    level: 'beginner',
    phrases: [
      {
        id: 'lnp-1',
        order: 1,
        source: 'Good morning',
        target: 'Buenos días',
        note: 'greeting',
        pronunciation: null,
      },
    ],
    label: 'Local phrasebook',
    note: 'Local-only phrasebook.',
    created_at: NOW,
    updated_at: NOW,
    page_url: '/api/language/decks/lng-1/page',
    export_url: '/api/language/decks/lng-1/export?format=html',
  };

  it('runs a Language Studio roleplay transcript with labelled fallback reply', async () => {
    let turnBody: Record<string, unknown> | null = null;
    fetchMock = installFetchMock([
      voicesRoute,
      { path: '/api/language/decks', body: { decks: [deck] } },
      {
        method: 'POST',
        path: '/api/language/decks/lng-1/roleplay',
        body: {
          deck_id: 'lng-1',
          title: 'Travel Spanish',
          language: 'es',
          language_title: 'Spanish',
          level: 'beginner',
          reply: 'Scripted roleplay practice (Spanish, beginner): imagine a friendly everyday conversation. Start by trying to say: "Buenos días"',
          source: 'fallback',
          label: 'Scripted local fallback (no LLM)',
          note: 'No real LLM is configured (mock provider), so this is a deterministic scripted practice prompt, not AI-generated output.',
          created_at: NOW,
        },
      },
      {
        method: 'POST',
        path: '/api/language/decks/lng-1/roleplay/turn',
        body: (request: RecordedRequest) => {
          turnBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            deck_id: 'lng-1',
            user_text: 'Buenos días, soy Alex',
            reply: 'Scripted practice reply: you wrote "Buenos días, soy Alex". Keep going by trying another phrase from this deck: "Buenos días"',
            source: 'fallback',
            label: 'Scripted local fallback (no LLM)',
            note: 'No real LLM is configured (mock provider), so this is a deterministic scripted practice reply, not AI-generated output.',
            created_at: NOW,
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<LanguageStudio />, { route: '/studios/language' });
    const region = await screen.findByRole('region', { name: 'Roleplay in this language' });
    expect(within(region).getByText('Roleplay in this language')).toBeInTheDocument();
    await user.click(within(region).getByRole('button', { name: 'Start roleplay' }));
    const transcript = await within(region).findByLabelText('Roleplay transcript');
    expect(within(transcript).getByText(/Start by trying to say/)).toBeInTheDocument();
    expect(within(region).getByText('Scripted local fallback (no LLM)')).toBeInTheDocument();
    expect(within(region).getByText(/not AI-generated output/)).toBeInTheDocument();

    await user.type(within(region).getByLabelText('Your reply'), 'Buenos días, soy Alex');
    await user.click(within(region).getByRole('button', { name: 'Send reply' }));
    await waitFor(() =>
      expect(within(region).getByText(/you wrote "Buenos días, soy Alex"/)).toBeInTheDocument(),
    );
    expect(within(transcript).getAllByText(/Buenos días, soy Alex/).length).toBeGreaterThan(0);
    expect(turnBody).toEqual({ user_text: 'Buenos días, soy Alex' });
  });

  it('checks spoken pronunciation audio in Language Studio', async () => {
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      voicesRoute,
      { path: '/api/language/decks', body: { decks: [deck] } },
      {
        method: 'POST',
        path: '/api/language/decks/lng-1/phrases/lnp-1/pronunciation-audio',
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return {
            deck_id: 'lng-1',
            phrase_id: 'lnp-1',
            target: 'Buenos días',
            transcript: 'Buenos días',
            spoken_text: 'Buenos días',
            score: 100,
            matched: true,
            feedback: 'Excellent match - the transcript matches the phrase closely.',
            method: 'local-stt-text-similarity',
            label: 'Local speech transcription comparison',
            language: 'es',
            duration_seconds: 1.2,
            note: 'Transcribed locally by the worker speech recognition model, then compared with the phrase using normalized text similarity. This is not phoneme-level pronunciation scoring; real phoneme scoring needs a local acoustic model.',
            created_at: NOW,
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<LanguageStudio />, { route: '/studios/language' });
    const board = await screen.findByRole('region', { name: 'Phrasebook' });
    expect(within(board).getAllByText('Check spoken pronunciation').length).toBeGreaterThan(0);
    await user.upload(
      within(board).getByLabelText('Spoken pronunciation audio'),
      new File(['fake-audio'], 'greeting.wav', { type: 'audio/wav' }),
    );
    await user.click(within(board).getByRole('button', { name: 'Check spoken pronunciation' }));
    const result = await within(board).findByLabelText('Spoken pronunciation result');
    expect(within(result).getByText(/Spoken match score: 100\/100/)).toBeInTheDocument();
    expect(within(result).getByText(/Transcript: Buenos días/)).toBeInTheDocument();
    expect(within(result).getByText(/Excellent match/)).toBeInTheDocument();
    expect(within(result).getByText(/not phoneme-level pronunciation scoring/)).toBeInTheDocument();
    expect(submitted).not.toBeNull();
    expect((submitted!.get('audio') as File).name).toBe('greeting.wav');
  });
});

describe('Wave 2 batch 5 studio Revoice cards', () => {
  it('mounts RevoicePanel in a Revoice a host clip card in Live Show Studio', async () => {
    fetchMock = installFetchMock([{ path: '/api/live-show/projects', body: { projects: [] } }]);
    renderWithProviders(<LiveShowStudio />, { route: '/studios/live-show' });
    expect(await screen.findByText('Revoice a host clip')).toBeInTheDocument();
    expect(screen.getByText('Revoice a speech clip')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Revoice a speech clip' })).toBeInTheDocument();
  });

  it('mounts RevoicePanel in a compact card in Shorts Studio', async () => {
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
    renderWithProviders(<ShortsStudio />, { route: '/studios/shorts' });
    expect(await screen.findByText('Revoice a short clip')).toBeInTheDocument();
    expect(screen.getByText('Revoice a speech clip')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Revoice a speech clip' })).toBeInTheDocument();
  });

  it('mounts RevoicePanel in a compact card in Documentary Studio', async () => {
    fetchMock = installFetchMock([
      { path: '/api/documentary/projects', body: { projects: [] } },
    ]);
    renderWithProviders(<DocumentaryStudio />, { route: '/studios/documentary' });
    expect(await screen.findByText('Revoice a narration clip')).toBeInTheDocument();
    expect(screen.getByText('Revoice a speech clip')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Revoice a speech clip' })).toBeInTheDocument();
  });
});
