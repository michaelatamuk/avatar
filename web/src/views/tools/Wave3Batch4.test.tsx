import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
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
import { DubStudio } from '../studios/DubStudio';
import { ExhibitStudio } from '../studios/ExhibitStudio';
import { LiveShowStudio } from '../studios/LiveShowStudio';
import { OtherToolsView } from '../studios/OtherToolsView';
import { TalkView } from '../talk/TalkView';
import { PersonaView } from '../persona/PersonaView';
import { Avatar3DPanel } from './Avatar3DPanel';
import { InterpreterPanel } from './InterpreterPanel';

let fetchMock: FetchMock | null = null;

beforeEach(() => {
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:wave3-batch4'),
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

const NOW = '2026-01-15T10:00:00Z';

const interpreterInfoFixture = {
  label: 'Local text interpreter (streaming fallback)',
  local_only: true,
  worker_required: true,
  available: true,
  fallback_available: true,
  streaming_worker_available: false,
  needs_local_streaming_worker: true,
  mode: 'text-fallback',
  worker: {},
  optional_engine: 'SeamlessStreaming / quantized Omni on the local worker (optional, not enabled)',
  languages: [
    { code: 'en', title: 'English' },
    { code: 'es', title: 'Spanish' },
    { code: 'fr', title: 'French' },
  ],
  note: 'Streaming speech-to-speech translation needs a local streaming translation worker (SeamlessStreaming / quantized Omni); using text translation through the configured non-mock LLM or a deterministic labelled local phrase/echo fallback.',
  streaming_note:
    'Streaming speech-to-speech translation needs a local streaming translation worker (SeamlessStreaming / quantized Omni); no fake streaming audio is produced.',
  fallback_note:
    'Fallback uses the existing local Dub pipeline (STT + LLM + TTS) with a latency note; text translation uses the configured non-mock LLM, or a deterministic labelled local phrase/echo fallback when no non-mock LLM is available.',
  endpoints: ['GET /api/interpreter/info', 'POST /api/interpreter/sessions'],
};

const interpreterSessionFixture = {
  id: 'it-1234567890ab',
  created_at: NOW,
  updated_at: NOW,
  title: 'Cafe chat',
  source_language: 'en',
  source_language_title: 'English',
  target_language: 'es',
  target_language_title: 'Spanish',
  mode: 'text-fallback',
  streaming_worker_available: false,
  turns: [],
  turn_count: 0,
  label: interpreterInfoFixture.label,
  local_only: true,
  note: interpreterInfoFixture.note,
  streaming_note: interpreterInfoFixture.streaming_note,
  fallback_note: interpreterInfoFixture.fallback_note,
};

const interpreterTurnNote =
  'Streaming speech-to-speech translation needs a local streaming translation worker (SeamlessStreaming / quantized Omni); no fake streaming audio is produced. Fallback used because the configured LLM is the offline mock. Deterministic local phrasebook fallback (limited phrases), not a full translator; streaming translation needs a local streaming worker.';

const interpreterResultFixture = {
  session_id: interpreterSessionFixture.id,
  turn_id: 'tr-abcdef123456',
  mode: 'text-fallback',
  streaming_worker_available: false,
  local_only: true,
  label: interpreterInfoFixture.label,
  source_language: 'en',
  target_language: 'es',
  text: 'Hello',
  translation: 'Hola',
  translated_text: 'Hola',
  provider: 'local-phrase',
  provider_label: 'Local phrasebook fallback',
  fallback: true,
  fallback_kind: 'phrase',
  streaming_note: interpreterInfoFixture.streaming_note,
  note: interpreterTurnNote,
  turn_count: 1,
  created_at: NOW,
};

const avatar3dInfoNoWorker = {
  label: 'Local avatar 3D (portrait to static GLB)',
  local_only: true,
  worker_required: true,
  available: false,
  fallback_available: false,
  sculpt_available: false,
  rigged_avatar_available: false,
  static_glb_available: false,
  needs_local_sculpt_worker: true,
  needs_local_avatar3d_worker: true,
  worker: { sculpt: {}, avatar3d: {} },
  worker_sculpt_available: false,
  worker_avatar3d_available: false,
  optional_engine: 'PIFuHD / ECON / TeCH / SMPL-X fitting on the local avatar-3d worker (optional, not enabled)',
  viewer: {
    available: true,
    kind: 'static-glb-download+portrait-preview',
    rigged_animation: false,
    rigged_worker_available: false,
    note: 'Viewer/export: static GLB download and source-portrait preview only; a live rigged 3D viewer and animated 3D avatar clips need a local avatar-3d worker.',
  },
  viewer_note:
    'Viewer/export: static GLB download and source-portrait preview only; a live rigged 3D viewer and animated 3D avatar clips need a local avatar-3d worker.',
  rigged_note:
    'Rigged 3D avatar animation needs local avatar-3d worker (PIFuHD/ECON/TeCH/SMPL-X); no fake rig or animated avatar clip is produced.',
  create_message:
    '3D avatar model generation needs local TripoSR sculpt worker; no fake 3D model was produced.',
  note: 'Single-photo 3D head/body and rigged animation need a local avatar-3d worker (PIFuHD/ECON/TeCH/SMPL-X); static GLB models use the local TripoSR sculpt worker when available, otherwise creation returns an honest 422.',
  endpoints: ['GET /api/avatar-3d/info', 'GET /api/avatar-3d/models', 'POST /api/avatar-3d/models'],
};

const avatar3dInfoSculptReady = {
  ...avatar3dInfoNoWorker,
  fallback_available: true,
  sculpt_available: true,
  static_glb_available: true,
  needs_local_sculpt_worker: false,
  worker_sculpt_available: true,
};

const avatar3dModelFixture = {
  id: 'av3d-1234567890ab',
  created_at: NOW,
  label: 'AI-generated 3D',
  local_only: true,
  format: 'glb',
  media_type: 'model/gltf-binary',
  filename: 'scl-20260115-100000-abc123.glb',
  bytes: 4096,
  width: 64,
  height: 48,
  sculpt_model_id: 'scl-20260115-100000-abc123',
  glb_url: '/api/sculpt/models/scl-20260115-100000-abc123/file',
  download_url: '/api/sculpt/models/scl-20260115-100000-abc123/file',
  preview_url: '/api/sculpt/models/scl-20260115-100000-abc123/original',
  original_url: '/api/sculpt/models/scl-20260115-100000-abc123/original',
  rigged: false,
  rigged_available: false,
  rigged_note:
    'Rigged 3D avatar animation needs local avatar-3d worker (PIFuHD/ECON/TeCH/SMPL-X); no fake rig or animated avatar clip is produced.',
  note: 'Static 3D avatar GLB generated locally by the TripoSR sculpt worker; rigged animation needs local avatar-3d worker.',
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

describe('Wave 3 batch 4 InterpreterPanel', () => {
  it('creates a session, translates text and shows honest fallback notes and transcript', async () => {
    let createBody: Record<string, unknown> | null = null;
    let translateBody: Record<string, unknown> | null = null;
    fetchMock = installFetchMock([
      { path: '/api/interpreter/info', body: interpreterInfoFixture },
      { path: '/api/interpreter/sessions', body: { sessions: [] } },
      {
        method: 'POST',
        path: '/api/interpreter/sessions',
        status: 201,
        body: (request: RecordedRequest) => {
          createBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return interpreterSessionFixture;
        },
      },
      {
        method: 'POST',
        path: `/api/interpreter/sessions/${interpreterSessionFixture.id}/translate`,
        body: (request: RecordedRequest) => {
          translateBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return interpreterResultFixture;
        },
      },
    ]);
    const { user } = renderWithProviders(<InterpreterPanel />, { route: '/tools' });
    expect(
      await screen.findByRole('heading', { name: 'Translate text in a bilingual session' }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('status')).toHaveTextContent(/needs a local streaming translation worker/);
    expect(screen.getByText(interpreterInfoFixture.note)).toBeInTheDocument();
    expect(screen.getByText(interpreterInfoFixture.streaming_note)).toBeInTheDocument();
    expect(screen.getByText(interpreterInfoFixture.fallback_note)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Interpreter session title'), 'Cafe');
    await user.selectOptions(screen.getByLabelText('Source language'), 'en');
    await user.selectOptions(screen.getByLabelText('Target language'), 'es');
    await user.click(screen.getByRole('button', { name: 'Start interpreter session' }));
    await waitFor(() => expect(createBody).toEqual({ source_language: 'en', target_language: 'es', title: 'Cafe' }));
    expect(await screen.findByLabelText('Interpreter session')).toHaveValue(interpreterSessionFixture.id);

    await user.type(screen.getByLabelText('Text to translate'), 'Hello');
    await user.click(screen.getByRole('button', { name: 'Translate text' }));
    const transcript = await screen.findByLabelText('Interpreter transcript');
    expect(translateBody).toEqual({ text: 'Hello' });
    expect(transcript).toHaveTextContent('Source (en): Hello');
    expect(transcript).toHaveTextContent('Translation (es): Hola');
    expect(within(transcript).getByText('Local phrasebook fallback')).toBeInTheDocument();
    expect(screen.getByText(interpreterTurnNote, { selector: '.creator-note' })).toBeInTheDocument();
  });

  it('selects an existing session and shows its turns, then surfaces translate errors', async () => {
    const firstSession = {
      ...interpreterSessionFixture,
      id: 'it-aaaaaaaaaaaa',
      title: 'First chat',
      turns: [
        {
          id: 'tr-aaaaaaaaaaaa',
          text: 'Thank you',
          translation: 'Gracias',
          provider: 'local-phrase',
          provider_label: 'Local phrasebook fallback',
          fallback: true,
          note: 'phrasebook fallback',
        },
      ],
      turn_count: 1,
    };
    const secondSession = {
      ...interpreterSessionFixture,
      id: 'it-bbbbbbbbbbbb',
      title: 'Second chat',
      target_language: 'fr',
      target_language_title: 'French',
    };
    const detail = 'Text is too long (max 4000 characters)';
    fetchMock = installFetchMock([
      { path: '/api/interpreter/info', body: interpreterInfoFixture },
      { path: '/api/interpreter/sessions', body: { sessions: [firstSession, secondSession] } },
      {
        method: 'POST',
        path: `/api/interpreter/sessions/${secondSession.id}/translate`,
        status: 422,
        body: { detail },
      },
    ]);
    const { user } = renderWithProviders(<InterpreterPanel />, { route: '/tools' });
    const transcript = await screen.findByLabelText('Interpreter transcript');
    expect(transcript).toHaveTextContent('Source (en): Thank you');
    expect(transcript).toHaveTextContent('Translation (es): Gracias');
    await user.selectOptions(screen.getByLabelText('Interpreter session'), secondSession.id);
    expect(screen.queryByLabelText('Interpreter transcript')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Text to translate'), 'Hello there');
    await user.click(screen.getByRole('button', { name: 'Translate text' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(detail);
  });
});

describe('Wave 3 batch 4 Avatar3DPanel', () => {
  it('shows honest notes and disables creation without the local TripoSR sculpt worker', async () => {
    fetchMock = installFetchMock([
      { path: '/api/avatar-3d/info', body: avatar3dInfoNoWorker },
      { path: '/api/avatar-3d/models', body: { models: [] } },
    ]);
    const { user } = renderWithProviders(<Avatar3DPanel />, { route: '/tools' });
    expect(
      await screen.findByRole('heading', { name: 'Create a 3D avatar from a portrait' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/Needs local TripoSR sculpt worker/);
    expect(screen.getByText(avatar3dInfoNoWorker.note)).toBeInTheDocument();
    expect(screen.getByText(avatar3dInfoNoWorker.viewer_note)).toBeInTheDocument();
    expect(screen.getByText(avatar3dInfoNoWorker.rigged_note)).toBeInTheDocument();
    await user.upload(
      screen.getByLabelText('Portrait photo for 3D avatar'),
      new File(['fake-png'], 'portrait.png', { type: 'image/png' }),
    );
    const button = screen.getByRole('button', { name: 'Create 3D avatar' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('title', avatar3dInfoNoWorker.create_message);
  });

  it('uploads a portrait and lists the returned GLB record with preview and download link', async () => {
    let body: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/avatar-3d/info', body: avatar3dInfoSculptReady },
      { path: '/api/avatar-3d/models', body: { models: [] } },
      {
        method: 'POST',
        path: '/api/avatar-3d/models',
        status: 201,
        body: (request: RecordedRequest) => {
          body = request.body as FormData;
          return avatar3dModelFixture;
        },
      },
    ]);
    const { user } = renderWithProviders(<Avatar3DPanel />, { route: '/tools' });
    expect(
      await screen.findByRole('heading', { name: 'Create a 3D avatar from a portrait' }),
    ).toBeInTheDocument();
    await screen.findByText(avatar3dInfoSculptReady.rigged_note);
    await user.upload(
      screen.getByLabelText('Portrait photo for 3D avatar'),
      new File(['fake-png'], 'portrait.png', { type: 'image/png' }),
    );
    await user.click(screen.getByRole('button', { name: 'Create 3D avatar' }));
    const models = await screen.findByLabelText('Avatar 3D models');
    expect(body).not.toBeNull();
    expect((body!.get('image') as File).name).toBe('portrait.png');
    expect(within(models).getByText('AI-generated 3D')).toBeInTheDocument();
    expect(within(models).getByAltText('Source portrait for av3d-1234567890ab')).toHaveAttribute(
      'src',
      avatar3dModelFixture.preview_url,
    );
    expect(within(models).getByRole('link', { name: 'Download GLB' })).toHaveAttribute(
      'href',
      avatar3dModelFixture.glb_url,
    );
    expect(within(models).getByText(avatar3dModelFixture.rigged_note)).toBeInTheDocument();
  });

  it('shows the honest 422 error when the local sculpt worker fails', async () => {
    const detail =
      '3D avatar model generation needs local TripoSR sculpt worker; no fake 3D model was produced.';
    fetchMock = installFetchMock([
      { path: '/api/avatar-3d/info', body: avatar3dInfoSculptReady },
      { path: '/api/avatar-3d/models', body: { models: [] } },
      {
        method: 'POST',
        path: '/api/avatar-3d/models',
        status: 422,
        body: { detail },
      },
    ]);
    const { user } = renderWithProviders(<Avatar3DPanel />, { route: '/tools' });
    await screen.findByText(avatar3dInfoSculptReady.rigged_note);
    await user.upload(
      screen.getByLabelText('Portrait photo for 3D avatar'),
      new File(['fake-png'], 'portrait.png', { type: 'image/png' }),
    );
    await user.click(screen.getByRole('button', { name: 'Create 3D avatar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(detail);
  });
});

describe('Wave 3 batch 4 tools page and studio hooks', () => {
  it('exposes batch 4 cards and mounted panels on the tools page', async () => {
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
        path: '/api/erase/info',
        body: {
          label: 'Worker-gated erase',
          local_only: true,
          worker_required: true,
          available: false,
          needs_local_erase_worker: true,
          worker: {},
          note: 'Object removal needs local inpaint/removal worker (LaMa/ProPainter).',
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
      {
        path: '/api/duplex/info',
        body: {
          label: 'Turn-based voice pipeline (duplex fallback)',
          local_only: true,
          worker_required: true,
          available: true,
          fallback_available: true,
          full_duplex_available: false,
          needs_local_omni_worker: true,
          mode: 'turn-based',
          worker: {},
          note: 'Full-duplex speech-to-speech needs a local Omni worker; using the turn-based local pipeline.',
          latency_note: 'No barge-in.',
          endpoints: [],
        },
      },
      { path: '/api/interpreter/info', body: interpreterInfoFixture },
      { path: '/api/interpreter/sessions', body: { sessions: [] } },
      { path: '/api/avatar-3d/info', body: avatar3dInfoNoWorker },
      { path: '/api/avatar-3d/models', body: { models: [] } },
    ]);
    renderWithProviders(<OtherToolsView />, { route: '/tools' });
    expect(
      await screen.findByRole('link', { name: 'Open Translate in a bilingual session' }),
    ).toHaveAttribute('href', '#tool-interpreter');
    expect(
      screen.getByRole('link', { name: 'Open Create a 3D avatar' }),
    ).toHaveAttribute('href', '#tool-avatar-3d');
    expect(
      screen.getByRole('heading', { name: 'Interpreter and 3D avatar' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Interpreter' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Avatar 3D' })).toBeInTheDocument();
    expect(await screen.findByText(interpreterInfoFixture.note)).toBeInTheDocument();
    expect(await screen.findByText(avatar3dInfoNoWorker.note)).toBeInTheDocument();
  });

  it('adds a compact text interpreter card in Dub Studio', async () => {
    fetchMock = installFetchMock([
      ...commonRoutes,
      { path: '/api/dub/jobs', body: { jobs: [] } },
      { path: '/api/dub/languages', body: { languages: [] } },
      { path: '/api/interpreter/info', body: interpreterInfoFixture },
      { path: '/api/interpreter/sessions', body: { sessions: [] } },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/studios/dub" element={<DubStudio />} />
        </Routes>
      </Providers>,
      { route: '/studios/dub' },
    );
    expect(
      await screen.findByRole('heading', { name: 'Dub your video into another language' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Interpreter' })).not.toBeInTheDocument();
    await user.click(screen.getByText('Translate text (interpreter fallback)'));
    expect(await screen.findByRole('region', { name: 'Interpreter' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Translate text in a bilingual session' }),
    ).toBeInTheDocument();
    expect(await screen.findByText(interpreterInfoFixture.note)).toBeInTheDocument();
  });

  it('adds a compact text interpreter card in TalkView', async () => {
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
      { path: '/api/conversations/conv-1', body: makeConversationDetail(conversation, []) },
      { path: '/api/interpreter/info', body: interpreterInfoFixture },
      { path: '/api/interpreter/sessions', body: { sessions: [] } },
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
    expect(screen.queryByRole('region', { name: 'Interpreter' })).not.toBeInTheDocument();
    await user.click(screen.getByText('Translate text (local LLM or script fallback)'));
    expect(await screen.findByRole('region', { name: 'Interpreter' })).toBeInTheDocument();
    expect(await screen.findByText(interpreterInfoFixture.note)).toBeInTheDocument();
  });

  it('adds compact avatar 3D hooks in PersonaView and Exhibit Studio', async () => {
    const persona = makePersona({ id: 'persona-nova', name: 'Nova', photo_url: '/nova.jpg' });
    fetchMock = installFetchMock([
      ...commonRoutes,
      { path: '/api/personas', body: [persona] },
      { path: '/api/coach/sessions', body: [] },
      { path: '/api/presenter/scripts', body: [] },
      { path: '/api/presenter/jobs', body: [] },
      { path: '/api/personas/persona-nova/memories', body: [] },
      { path: '/api/personas/persona-nova/memory-candidates', body: [] },
      { path: '/api/personas/persona-nova/knowledge', body: [] },
      { path: '/api/knowledge/status', body: { configured: false, model: '', provider: '' } },
      { path: '/api/avatar-3d/info', body: avatar3dInfoNoWorker },
      { path: '/api/avatar-3d/models', body: { models: [] } },
    ]);
    const personaView = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/personas/:id/:tab?" element={<PersonaView />} />
        </Routes>
      </Providers>,
      { route: '/personas/persona-nova/look' },
    );
    const personaSummary = await screen.findByText('Create a 3D avatar from a photo');
    await personaSummary.click();
    expect(await screen.findByRole('region', { name: 'Avatar 3D' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Create a 3D avatar from a portrait' }),
    ).toBeInTheDocument();
    expect(await screen.findByText(avatar3dInfoNoWorker.note)).toBeInTheDocument();
    personaView.unmount();

    fetchMock.restore();
    fetchMock = installFetchMock([
      { path: '/api/exhibit/projects', body: { projects: [] } },
      { path: '/api/avatar-3d/info', body: avatar3dInfoNoWorker },
      { path: '/api/avatar-3d/models', body: { models: [] } },
    ]);
    const exhibit = renderWithProviders(<ExhibitStudio />, { route: '/studios/exhibit' });
    const exhibitSummary = await screen.findByText(
      'Create a 3D avatar from a portrait (needs local sculpt worker)',
    );
    await exhibitSummary.click();
    expect(await screen.findByRole('region', { name: 'Avatar 3D' })).toBeInTheDocument();
    expect(await screen.findByText(avatar3dInfoNoWorker.rigged_note)).toBeInTheDocument();
    exhibit.unmount();
  });

  it('shows an honest disabled 3D avatar clip card in Present Studio and Live Show Studio', async () => {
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
      { path: '/api/avatar-3d/info', body: avatar3dInfoNoWorker },
    ]);
    const present = renderWithProviders(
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
    expect(screen.queryByRole('region', { name: '3D avatar clip' })).not.toBeInTheDocument();
    await screen.getByText('3D avatar clip (needs local avatar-3d worker)').click();
    const presentCard = await screen.findByRole('region', { name: '3D avatar clip' });
    expect(within(presentCard).getByRole('status')).toHaveTextContent(
      /Rigged 3D avatar animation needs local avatar-3d worker/,
    );
    expect(
      within(presentCard).getByRole('button', { name: /Generate 3D avatar clip \(needs local avatar-3d worker\)/ }),
    ).toBeDisabled();
    expect(within(presentCard).getByRole('link', { name: 'Open Avatar 3D tool' })).toHaveAttribute(
      'href',
      '/tools#tool-avatar-3d',
    );
    present.unmount();

    fetchMock.restore();
    fetchMock = installFetchMock([
      { path: '/api/live-show/projects', body: { projects: [] } },
      { path: '/api/avatar-3d/info', body: avatar3dInfoNoWorker },
    ]);
    const live = renderWithProviders(<LiveShowStudio />, { route: '/studios/live-show' });
    expect(await screen.findByRole('heading', { name: 'Plan a live show rundown' })).toBeInTheDocument();
    await screen.getByText('3D avatar clip (needs local avatar-3d worker)').click();
    const liveCard = await screen.findByRole('region', { name: '3D avatar clip' });
    expect(
      within(liveCard).getByRole('button', { name: /Generate 3D avatar clip/ }),
    ).toBeDisabled();
    expect(within(liveCard).getByRole('status')).toHaveTextContent(
      /animated 3D avatar clips need a local avatar-3d worker/,
    );
    live.unmount();
  });
});
