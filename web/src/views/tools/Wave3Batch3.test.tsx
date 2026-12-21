import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import {
  makeAuthStatus,
  makeConversation,
  makeConversationDetail,
  makeMeta,
  makePersona,
  makeVoiceStatus,
} from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ToastProvider } from '../../ui/Toast';
import { CapabilitiesProvider } from '../../state/CapabilitiesProvider';
import { ConversationsProvider } from '../../state/ConversationsProvider';
import { LiveCallProvider } from '../../state/LiveCallProvider';
import { PersonasProvider } from '../../state/PersonasProvider';
import { VoiceProvider } from '../../state/VoiceProvider';
import { PresentStudio } from '../present/PresentStudio';
import { CareRunner } from '../studios/CareRunner';
import { OtherToolsView } from '../studios/OtherToolsView';
import { PodcastStudio } from '../studios/PodcastStudio';
import { TalkView } from '../talk/TalkView';
import { DuplexPanel } from './DuplexPanel';
import { ExpressPanel } from './ExpressPanel';
import { GazePanel } from './GazePanel';
import { SensePanel } from './SensePanel';

let fetchMock: FetchMock | null = null;

beforeEach(() => {
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:wave3-batch3'),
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
  window.localStorage.clear();
  vi.restoreAllMocks();
});

function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <CapabilitiesProvider>
        <PersonasProvider>
          <ConversationsProvider>
            <VoiceProvider>
              <LiveCallProvider>{children}</LiveCallProvider>
            </VoiceProvider>
          </ConversationsProvider>
        </PersonasProvider>
      </CapabilitiesProvider>
    </ToastProvider>
  );
}

const duplexInfoFixture = {
  label: 'Turn-based voice pipeline (duplex fallback)',
  local_only: true,
  worker_required: true,
  available: true,
  fallback_available: true,
  full_duplex_available: false,
  needs_local_omni_worker: true,
  mode: 'turn-based',
  worker: {},
  note: 'Full-duplex speech-to-speech needs a local Omni worker (Qwen2.5-Omni/Qwen3-Omni/MiniCPM-o/Moshi); using the existing turn-based local STT + LLM + TTS pipeline with a latency note.',
  latency_note:
    'Turn-based pipeline: it waits for your whole utterance, then runs STT + LLM + TTS one after another; there is no barge-in or full-duplex overlap.',
  endpoints: ['GET /api/duplex/info', 'POST /api/duplex/sessions', 'POST /api/duplex/sessions/{id}/turn'],
};

const duplexSessionFixture = {
  id: 'dx-1234567890ab',
  persona_name: '',
  language: 'en',
  voice_id: 'default',
  mode: 'turn-based',
  full_duplex_available: false,
  turns: [],
  turn_count: 0,
  label: duplexInfoFixture.label,
  local_only: true,
  note: duplexInfoFixture.note,
  latency_note: duplexInfoFixture.latency_note,
};

const duplexTurnNote =
  'Full-duplex speech-to-speech needs a local Omni worker (Qwen2.5-Omni/Qwen3-Omni/MiniCPM-o/Moshi); using the existing turn-based local STT + LLM + TTS pipeline with a latency note.';

const duplexTurnFixture = {
  session_id: duplexSessionFixture.id,
  turn_id: 'dt-abcdef123456',
  mode: 'turn-based',
  full_duplex_available: false,
  local_only: true,
  label: duplexInfoFixture.label,
  input_source: 'text',
  text: 'Hello there',
  transcript: 'Hello there',
  reply: 'Hi! This is the local turn-based pipeline.',
  audio_url: `/api/duplex/sessions/${duplexSessionFixture.id}/audio/dt-abcdef123456`,
  audio_available: true,
  latency_note: duplexInfoFixture.latency_note,
  latency_ms: 12,
  note: duplexTurnNote,
  turn_count: 1,
  created_at: '2026-01-15T10:00:00Z',
};

const commonRoutes = [
  { path: '/api/auth/status', body: makeAuthStatus() },
  { path: '/api/meta', body: makeMeta() },
  {
    path: '/api/voice/status',
    body: makeVoiceStatus({ configured: true, available: true, tts: true, stt: true }),
  },
  { path: '/api/voices', body: { voices: [], default_voice: 'default' } },
  { path: '/api/live/transport', body: { mode: 'websocket' } },
];

describe('Wave 3 batch 3 ExpressPanel and GazePanel', () => {
  it('shows honest notices and 422 errors for express without a worker', async () => {
    let body: FormData | null = null;
    const detail =
      'Expression and micro-expression animation needs local expression/EMO-style worker; no fake expression clip was produced.';
    fetchMock = installFetchMock([
      {
        method: 'POST',
        path: '/api/express/clips',
        status: 422,
        body: (request: RecordedRequest) => {
          body = request.body as FormData;
          return { detail };
        },
      },
    ]);
    const { user } = renderWithProviders(<ExpressPanel />, { route: '/tools' });
    expect(
      await screen.findByRole('heading', { name: 'Add full-face expression to a clip' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/needs local expression\/EMO-style worker/);
    await user.upload(
      screen.getByLabelText('Video or image to animate'),
      new File(['fake-mp4'], 'clip.mp4', { type: 'video/mp4' }),
    );
    await user.click(screen.getByRole('button', { name: 'Animate expression' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(detail);
    expect(body).not.toBeNull();
    expect((body!.get('media') as File).name).toBe('clip.mp4');
  });

  it('shows honest notices and 422 errors for gaze without a worker', async () => {
    let body: FormData | null = null;
    const detail =
      'Eye-contact/gaze redirection needs local gaze/DeepVOG-style worker; no fake gaze-corrected clip was produced.';
    fetchMock = installFetchMock([
      {
        method: 'POST',
        path: '/api/gaze/clips',
        status: 422,
        body: (request: RecordedRequest) => {
          body = request.body as FormData;
          return { detail };
        },
      },
    ]);
    const { user } = renderWithProviders(<GazePanel />, { route: '/tools' });
    expect(
      await screen.findByRole('heading', { name: 'Add eye contact to a presenter clip' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/needs local gaze\/DeepVOG-style worker/);
    await user.upload(
      screen.getByLabelText('Presenter clip or image'),
      new File(['fake-png'], 'presenter.png', { type: 'image/png' }),
    );
    await user.click(screen.getByRole('button', { name: 'Redirect gaze' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(detail);
    expect(body).not.toBeNull();
    expect((body!.get('media') as File).name).toBe('presenter.png');
  });
});

describe('Wave 3 batch 3 SensePanel audio and face gates', () => {
  it('sends audio and face uploads and shows honest 422 gate messages', async () => {
    let audioBody: FormData | null = null;
    let faceBody: FormData | null = null;
    const audioDetail =
      'Audio emotion/prosody analysis needs local audio emotion/prosody worker; no fake scores were produced.';
    const faceDetail =
      'Face/posture/eye-contact analysis needs local face-signals worker; no fake face signals were produced.';
    fetchMock = installFetchMock([
      {
        method: 'POST',
        path: '/api/sense/analyze-audio',
        status: 422,
        body: (request: RecordedRequest) => {
          audioBody = request.body as FormData;
          return { detail: audioDetail };
        },
      },
      {
        method: 'POST',
        path: '/api/sense/analyze-face',
        status: 422,
        body: (request: RecordedRequest) => {
          faceBody = request.body as FormData;
          return { detail: faceDetail };
        },
      },
    ]);
    const { user } = renderWithProviders(<SensePanel />, { route: '/tools' });
    expect(
      await screen.findByRole('heading', { name: 'Check transcript heuristics' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Audio emotion\/prosody needs local audio/)).toBeInTheDocument();
    expect(
      screen.getByText(/Face\/posture\/eye-contact signals need local face-signals worker/),
    ).toBeInTheDocument();

    await user.upload(
      screen.getByLabelText('Audio clip for emotion analysis'),
      new File(['RIFF'], 'speech.wav', { type: 'audio/wav' }),
    );
    await user.click(screen.getByRole('button', { name: 'Analyze audio emotion' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(audioDetail);
    expect(audioBody).not.toBeNull();
    expect((audioBody!.get('audio') as File).name).toBe('speech.wav');

    await user.upload(
      screen.getByLabelText('Image or video for face signals'),
      new File(['fake-png'], 'face.png', { type: 'image/png' }),
    );
    await user.click(screen.getByRole('button', { name: 'Analyze face signals' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(faceDetail);
    expect(faceBody).not.toBeNull();
    expect((faceBody!.get('media') as File).name).toBe('face.png');
  });
});

describe('Wave 3 batch 3 DuplexPanel', () => {
  it('runs a turn-based session with transcript, audio reply and honest latency note', async () => {
    let sessionBody: Record<string, unknown> | null = null;
    let turnBody: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/duplex/info', body: duplexInfoFixture },
      {
        method: 'POST',
        path: '/api/duplex/sessions',
        status: 201,
        body: (request: RecordedRequest) => {
          sessionBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return duplexSessionFixture;
        },
      },
      {
        method: 'POST',
        path: `/api/duplex/sessions/${duplexSessionFixture.id}/turn`,
        body: (request: RecordedRequest) => {
          turnBody = request.body as FormData;
          return duplexTurnFixture;
        },
      },
    ]);
    const { user } = renderWithProviders(<DuplexPanel />, { route: '/tools' });
    expect(
      await screen.findByRole('heading', { name: 'Try a turn-based voice conversation' }),
    ).toBeInTheDocument();
    expect(await screen.findByText(duplexInfoFixture.note)).toBeInTheDocument();
    expect(screen.getByText(duplexInfoFixture.latency_note)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Message for turn-based duplex'), 'Hello there');
    await user.click(screen.getByRole('button', { name: 'Send turn' }));
    const transcript = await screen.findByLabelText('Duplex transcript');
    expect(sessionBody).toEqual({});
    expect(turnBody).not.toBeNull();
    expect(turnBody!.get('text')).toBe('Hello there');
    expect(transcript).toHaveTextContent('You: Hello there');
    expect(transcript).toHaveTextContent('Avatar: Hi! This is the local turn-based pipeline.');
    expect(within(transcript).getByLabelText('Duplex reply audio')).toHaveAttribute(
      'src',
      duplexTurnFixture.audio_url,
    );
    expect(screen.getByText(duplexTurnNote, { selector: '.creator-note' })).toBeInTheDocument();
  });

  it('shows an honest error when the pipeline is unavailable', async () => {
    fetchMock = installFetchMock([
      { path: '/api/duplex/info', body: duplexInfoFixture },
      {
        method: 'POST',
        path: '/api/duplex/sessions',
        body: duplexSessionFixture,
      },
      {
        method: 'POST',
        path: `/api/duplex/sessions/${duplexSessionFixture.id}/turn`,
        status: 503,
        body: {
          detail:
            'Audio transcription needs the local voice worker (Voice worker is not configured); send text instead or configure the worker.',
        },
      },
    ]);
    const { user } = renderWithProviders(<DuplexPanel />, { route: '/tools' });
    await screen.findByText(duplexInfoFixture.note);
    await user.type(screen.getByLabelText('Message for turn-based duplex'), 'Hello');
    await user.click(screen.getByRole('button', { name: 'Send turn' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Audio transcription needs the local voice worker',
    );
    expect(screen.queryByLabelText('Duplex transcript')).not.toBeInTheDocument();
  });
});

describe('Wave 3 batch 3 tools page and studio hooks', () => {
  it('exposes batch 3 cards and mounted panels on the tools page', async () => {
    fetchMock = installFetchMock([
      {
        path: '/api/diagram/presets',
        body: {
          presets: [{ id: 'calm', title: 'Calm' }],
          styles: [{ id: 'calm', title: 'Calm' }],
          default: 'calm',
          kinds: ['flowchart'],
          formats: ['svg'],
          label: 'Local diagram',
          local_only: true,
          worker_required: false,
          note: 'Local.',
        },
      },
      {
        path: '/api/mix-master/presets',
        body: {
          presets: [],
          ffmpeg_available: false,
          label: 'Local audio master',
          local_only: true,
          worker_required: false,
          note: 'No ffmpeg.',
        },
      },
      {
        path: '/api/sketch/info',
        body: {
          label: 'Sketch preview only',
          local_only: true,
          worker_required: true,
          available: false,
          preview_available: true,
          needs_local_sketch_worker: true,
          worker: {},
          note: 'Sketch preview only; generated image needs local sketch/ControlNet worker',
        },
      },
      {
        path: '/api/relight/presets',
        body: {
          presets: [],
          label: 'Local relight (basic grade)',
          local_only: true,
          worker_required: false,
          available: true,
          note: 'Pillow colour grade; real relighting needs local IC-Light/SwitchLight worker',
        },
      },
      {
        path: '/api/voice-design/info',
        body: {
          presets: [],
          directions: [],
          label: 'Local voice design',
          local_only: true,
          worker_required: false,
          available: true,
          note: 'No model weights.',
        },
      },
      { path: '/api/voice-design/voices', body: { voices: [] } },
      { path: '/api/duplex/info', body: duplexInfoFixture },
    ]);
    renderWithProviders(<OtherToolsView />, { route: '/tools' });
    expect(
      screen.getByRole('link', { name: 'Open Add expression to a clip' }),
    ).toHaveAttribute('href', '#tool-express');
    expect(
      screen.getByRole('link', { name: 'Open Redirect gaze in a clip' }),
    ).toHaveAttribute('href', '#tool-gaze');
    expect(
      screen.getByRole('link', { name: 'Open Try a turn-based conversation' }),
    ).toHaveAttribute('href', '#tool-duplex');
    expect(
      screen.getByRole('heading', { name: 'Express, gaze and duplex conversation' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Express' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Gaze' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Duplex conversation' })).toBeInTheDocument();
    expect(await screen.findByText(duplexInfoFixture.note)).toBeInTheDocument();
  });

  it('adds a compact expression and gaze card in Present Studio', async () => {
    const lyra = makePersona({
      id: 'persona-lyra',
      name: 'Lyra',
      mode: 'presenter',
      role_label: 'Presenter',
      photo_url: '/favicon.svg',
      enabled_jobs: ['present', 'talk'],
    });
    fetchMock = installFetchMock([
      ...commonRoutes,
      { path: '/api/personas', body: [lyra] },
      { path: '/api/conversations', body: [] },
      {
        path: '/api/presenter/styles',
        body: { styles: [{ id: 'neutral', name: 'Neutral', description: 'Clear.' }] },
      },
      {
        path: '/api/presenter/brand',
        body: {
          enabled: false,
          brand_name: '',
          tagline: '',
          accent_color: '#ff5f8f',
          overlay_available: true,
        },
      },
      { path: '/api/presenter/scripts', body: [] },
      { path: '/api/presenter/jobs', body: [] },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/present/new" element={<PresentStudio pollIntervalMs={20} />} />
        </Routes>
      </Providers>,
      { route: '/present/new?template=course-intro' },
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Turn a script into a talking head video' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Express' })).not.toBeInTheDocument();
    await user.click(screen.getByText('Add expression or eye contact (needs local worker)'));
    expect(await screen.findByRole('region', { name: 'Express' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Gaze' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Add full-face expression to a clip' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Add eye contact to a presenter clip' }),
    ).toBeInTheDocument();
  });

  it('adds a compact duplex demo box in TalkView', async () => {
    const nova = makePersona({
      id: 'persona-nova',
      name: 'Nova',
      mode: 'companion',
      photo_url: '/nova.jpg',
    });
    const conversation = makeConversation({
      id: 'conv-1',
      persona_id: 'persona-nova',
      mode: 'companion',
      title: 'Story time',
    });
    fetchMock = installFetchMock([
      ...commonRoutes,
      { path: '/api/personas', body: [nova] },
      { path: '/api/conversations', body: [conversation] },
      {
        path: '/api/conversations/conv-1',
        body: makeConversationDetail(conversation, []),
      },
      { path: '/api/duplex/info', body: duplexInfoFixture },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/talk" element={<TalkView />} />
        </Routes>
      </Providers>,
      { route: '/talk' },
    );
    expect(await screen.findByRole('heading', { name: 'Chat with Nova' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Duplex conversation' })).not.toBeInTheDocument();
    await user.click(screen.getByText('Try full-duplex conversation (turn-based fallback)'));
    expect(await screen.findByRole('region', { name: 'Duplex conversation' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Try a turn-based voice conversation' }),
    ).toBeInTheDocument();
    expect(await screen.findByText(duplexInfoFixture.latency_note)).toBeInTheDocument();
  });

  it('adds compact basic Sense hooks in Care and Podcast studios', async () => {
    fetchMock = installFetchMock([
      { path: '/api/reminiscence/themes', body: { themes: [] } },
      {
        path: '/api/reminiscence/settings',
        body: { staff_name: '', transcript_retention: false },
      },
      {
        path: '/api/reminiscence/stats',
        body: {
          sessions_total: 0,
          transcripts_retained: 0,
          photos_processed: 0,
          music_sessions: 0,
          camera_recordings: 0,
        },
      },
      { path: '/api/reminiscence/sessions', body: { sessions: [] } },
      { path: '/api/podcast/episodes', body: { episodes: [] } },
      ...commonRoutes,
      { path: '/api/personas', body: [] },
      { path: '/api/conversations', body: [] },
    ]);
    const care = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/studios/care" element={<CareRunner />} />
        </Routes>
      </Providers>,
      { route: '/studios/care' },
    );
    expect(await screen.findByText('Check conversation signals (basic, non-clinical)')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Check transcript heuristics' })).toBeInTheDocument();
    care.unmount();

    const podcast = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/studios/podcast" element={<PodcastStudio />} />
        </Routes>
      </Providers>,
      { route: '/studios/podcast' },
    );
    expect(
      await screen.findByText('Check delivery signals (basic transcript heuristics)'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Check transcript heuristics' })).toBeInTheDocument();
    podcast.unmount();
  });
});
