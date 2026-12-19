import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import {
  makeAuthStatus,
  makeMeta,
  makePersona,
  makeRenderJob,
  makeVoiceStatus,
} from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ToastProvider } from '../../ui/Toast';
import { CapabilitiesProvider } from '../../state/CapabilitiesProvider';
import { ConversationsProvider } from '../../state/ConversationsProvider';
import { LiveCallProvider } from '../../state/LiveCallProvider';
import { PersonasProvider } from '../../state/PersonasProvider';
import { VoiceProvider } from '../../state/VoiceProvider';
import { NextStepsShelf } from '../home/NextStepsShelf';
import { QuickClipStudio } from './QuickClipStudio';

let fetchMock: FetchMock | null = null;
beforeEach(() => {
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:quick-photo'),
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

const baseRoutes = (people: unknown[] = []) => [
  { path: '/api/auth/status', body: makeAuthStatus() },
  { path: '/api/meta', body: makeMeta() },
  { path: '/api/personas', body: people },
  {
    path: '/api/voice/status',
    body: makeVoiceStatus({ configured: false, available: false }),
  },
  {
    path: '/api/voices',
    body: { voices: [{ id: 'default', name: 'Default voice', languages: ['en'], clone: false }], default_voice: 'default' },
  },
  { path: '/api/live/transport', body: { mode: 'websocket' } },
  { path: '/api/conversations', body: [] },
];

const star = makePersona({
  id: 'persona-star',
  name: 'My clip star',
  tagline: 'Made from my photo',
  mode: 'presenter',
  photo_url: null,
});

describe('Photo clip quick flow', () => {
  it('uploads a photo, creates the star persona and queues the lip-sync clip', async () => {
    let personaBody: unknown = null;
    let jobBody: unknown = null;
    const job = makeRenderJob({
      id: 'job-quick',
      title: 'Hello from my photo',
      status: 'queued',
      persona_id: 'persona-star',
    });
    fetchMock = installFetchMock([
      ...baseRoutes(),
      {
        method: 'POST',
        path: '/api/personas',
        body: (request: RecordedRequest) => {
          personaBody = request.body;
          return star;
        },
      },
      {
        method: 'POST',
        path: /^\/api\/personas\/persona-star\/photo$/,
        body: { ...star, photo_url: '/api/personas/persona-star/photo' },
      },
      {
        method: 'POST',
        path: '/api/presenter/jobs',
        body: (request: RecordedRequest) => {
          jobBody = request.body;
          return job;
        },
      },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/present/quick" element={<QuickClipStudio />} />
          <Route path="/present/:clipId" element={<div>Quick clip result marker</div>} />
        </Routes>
      </Providers>,
      { route: '/present/quick' },
    );
    expect(
      screen.getByRole('heading', { name: 'Turn your photo into a talking clip.' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue with this photo' })).toBeDisabled();
    await user.upload(
      screen.getByLabelText('Choose your photo'),
      new File(['png-bytes'], 'me.png', { type: 'image/png' }),
    );
    expect(screen.getByAltText('Your photo preview')).toHaveAttribute('src', 'blob:quick-photo');
    await user.click(screen.getByRole('button', { name: 'Continue with this photo' }));
    const line = screen.getByLabelText('One line to say');
    expect((line as HTMLTextAreaElement).value).toBe('Hi! I just made my first talking clip in Avatar.');
    await user.clear(line);
    await user.type(line, 'Hello from my photo');
    await user.selectOptions(screen.getByLabelText('Frame'), '16:9');
    await user.click(screen.getByRole('button', { name: 'Create my clip' }));
    expect(await screen.findByText('Quick clip result marker')).toBeInTheDocument();
    expect(JSON.parse(String(personaBody))).toMatchObject({
      name: 'My clip star',
      mode: 'presenter',
      tagline: 'Made from my photo',
    });
    expect(
      fetchMock.calls.some(
        (call) => call.method === 'POST' && call.url === '/api/personas/persona-star/photo',
      ),
    ).toBe(true);
    expect(JSON.parse(String(jobBody))).toMatchObject({
      persona_id: 'persona-star',
      script: 'Hello from my photo',
      aspect: '16:9',
      captions: 'burned',
    });
  });

  it('reuses an existing "My clip star" persona and rejects non-image files', async () => {
    let personaPosts = 0;
    fetchMock = installFetchMock([
      ...baseRoutes([star]),
      {
        method: 'POST',
        path: '/api/personas',
        body: () => {
          personaPosts += 1;
          return star;
        },
      },
      {
        method: 'POST',
        path: /^\/api\/personas\/persona-star\/photo$/,
        body: { ...star, photo_url: '/api/personas/persona-star/photo' },
      },
      {
        method: 'POST',
        path: '/api/presenter/jobs',
        body: makeRenderJob({ id: 'job-reused', persona_id: 'persona-star' }),
      },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/present/quick" element={<QuickClipStudio />} />
          <Route path="/present/:clipId" element={<div>Reused star result</div>} />
        </Routes>
      </Providers>,
      { route: '/present/quick' },
    );
    await user.upload(
      screen.getByLabelText('Choose your photo'),
      new File([new Uint8Array(8 * 1024 * 1024 + 1)], 'huge.png', { type: 'image/png' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('That photo is larger than 8 MB.');
    expect(screen.getByRole('button', { name: 'Continue with this photo' })).toBeDisabled();
    await user.upload(
      screen.getByLabelText('Choose your photo'),
      new File(['jpg'], 'me.jpg', { type: 'image/jpeg' }),
    );
    await user.click(screen.getByRole('button', { name: 'Continue with this photo' }));
    // Wait for the provider's personas refresh to bring in the existing star persona.
    await waitFor(() =>
      expect(
        fetchMock!.calls.some((call) => call.method === 'GET' && call.url === '/api/personas'),
      ).toBe(true),
    );
    await user.click(screen.getByRole('button', { name: 'Create my clip' }));
    expect(await screen.findByText('Reused star result')).toBeInTheDocument();
    expect(personaPosts).toBe(0);
    expect(
      fetchMock.calls.some(
        (call) => call.method === 'POST' && call.url === '/api/personas/persona-star/photo',
      ),
    ).toBe(true);
  });
});

describe('Next steps shelf', () => {
  it('stays hidden before the first clip and ranks ten next things after it', () => {
    fetchMock = installFetchMock([
      ...baseRoutes([
        makePersona({ id: 'p1', name: 'Nova', mode: 'companion', voice_ready: false }),
      ]),
    ]);
    const first = renderWithProviders(
      <Providers>
        <NextStepsShelf hasClip={false} />
      </Providers>,
    );
    expect(screen.queryByRole('region', { name: 'Try next' })).not.toBeInTheDocument();
    first.unmount();

    renderWithProviders(
      <Providers>
        <NextStepsShelf hasClip />
      </Providers>,
    );
    const shelf = screen.getByRole('region', { name: 'Try next' });
    expect(shelf).toHaveTextContent('Your first clip is done. What sounds fun now?');
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(10);
    expect(items[0]).toHaveTextContent('Add your voice');
    expect(items[0]).toHaveTextContent('Suggested next');
    expect(items[1]).toHaveTextContent('Start a live call');
    expect(items[2]).toHaveTextContent('Chat and video replies');
    expect(items[3]).toHaveTextContent('Make a bedtime story');
    expect(items[4]).toHaveTextContent('Rehearse a real conversation');
    expect(items[5]).toHaveTextContent('Ask your own documents');
    expect(items[6]).toHaveTextContent('Record a memory');
    expect(items[7]).toHaveTextContent('Set up a venue docent');
    expect(items[8]).toHaveTextContent('Run a care session');
    expect(items[9]).toHaveTextContent('Tune models, privacy and Labs');
  });

  it('promotes the live call once a persona already has a voice', async () => {
    fetchMock = installFetchMock([
      ...baseRoutes([
        makePersona({
          id: 'p1',
          name: 'Nova',
          mode: 'companion',
          voice_ready: true,
        }),
      ]),
    ]);
    renderWithProviders(
      <Providers>
        <NextStepsShelf hasClip />
      </Providers>,
    );
    await waitFor(() => {
      const items = screen.getAllByRole('listitem');
      expect(items[0]).toHaveTextContent('Done');
      expect(items[0]).not.toHaveTextContent('Suggested next');
      expect(items[1]).toHaveTextContent('Suggested next');
    });
  });
});
