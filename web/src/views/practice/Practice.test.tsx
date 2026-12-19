import { afterEach, describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import {
  makeAuthStatus,
  makeCoachScenario,
  makeConversation,
  makeConversationDetail,
  makeMessage,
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
import { PracticeHome } from './PracticeHome';
import { PracticeRoom } from './PracticeRoom';
import { ReviewView } from './ReviewView';
import { PRACTICE_PLAN_KEY, loadPracticePlan } from './practicePlan';

let fetchMock: FetchMock | null = null;
afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
  window.localStorage.clear();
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

const coach = makePersona({ id: 'persona-vera', name: 'Vera', mode: 'coach' });
const scenario = makeCoachScenario({ id: 'interview', title: 'Job interview rehearsal' });
const conversation = makeConversation({ id: 'conv-1', persona_id: 'persona-vera', mode: 'coach' });

const common = [
  { path: '/api/auth/status', body: makeAuthStatus() },
  { path: '/api/meta', body: makeMeta() },
  { path: '/api/personas', body: [coach] },
  { path: '/api/voice/status', body: makeVoiceStatus({ configured: false, available: false }) },
  { path: '/api/voices', body: { voices: [], default_voice: 'default' } },
  { path: '/api/live/transport', body: { mode: 'websocket' } },
];

describe('PracticeHome, PlanBuilder and ReviewView', () => {
  it('starts a practice session from a goal and navigates to the room', async () => {
    fetchMock = installFetchMock([
      ...common,
      { path: '/api/conversations', body: [] },
      { path: '/api/coach/sessions', body: [] },
      {
        method: 'POST',
        path: '/api/coach/sessions',
        body: {
          session: {
            id: 'session-1',
            persona_id: 'persona-vera',
            conversation_id: 'conv-1',
            scenario,
            created_at: '2026-01-15T10:00:00Z',
            completed_at: null,
            scorecard: null,
          },
          conversation,
          assistant_message: makeMessage({ content: 'Tell me about yourself.' }),
        },
      },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/practice" element={<PracticeHome />} />
          <Route path="/practice/s/:id" element={<div>Room marker</div>} />
        </Routes>
      </Providers>,
      { route: '/practice' },
    );
    expect(
      await screen.findByRole('heading', { name: 'What are you getting ready for?' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Job interview/ }));
    expect(await screen.findByText(/Plan · Job interview/)).toBeInTheDocument();
    expect(screen.getByLabelText("Who's helping?")).toHaveValue('persona-vera');
    await user.click(screen.getByRole('button', { name: 'Start my first 5 minutes' }));
    expect(await screen.findByText('Room marker')).toBeInTheDocument();
    const post = fetchMock.calls.find((call) => call.method === 'POST' && call.url === '/api/coach/sessions');
    expect(JSON.parse(String(post!.body))).toMatchObject({
      persona_id: 'persona-vera',
      scenario_id: 'interview',
    });
    const plan = loadPracticePlan();
    expect(plan?.goalId).toBe('interview');
    expect(plan?.sessions).toBe(7);
    expect(window.localStorage.getItem(PRACTICE_PLAN_KEY)).toBeTruthy();
  });

  it('shows privacy copy and recent sessions on Practice home', async () => {
    fetchMock = installFetchMock([
      ...common,
      { path: '/api/conversations', body: [] },
      {
        path: '/api/coach/sessions',
        body: [
          {
            id: 'session-1',
            persona_id: 'persona-vera',
            conversation_id: 'conv-1',
            scenario,
            created_at: '2026-01-15T10:00:00Z',
            completed_at: null,
            scorecard: null,
          },
        ],
      },
    ]);
    renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/practice" element={<PracticeHome />} />
        </Routes>
      </Providers>,
      { route: '/practice' },
    );
    expect(await screen.findByText('Job interview rehearsal')).toBeInTheDocument();
    expect(screen.getByText(/save to your Library/)).toBeInTheDocument();
  });

  it('renders scorecard review with actions and navigates back to the room', async () => {
    const scorecard = {
      scenario_id: 'interview',
      scenario_title: 'Job interview rehearsal',
      overall: 3.6,
      scores: [{ criterion: 'Structure', score: 4, evidence: 'I led the migration.' }],
      strengths: ['Owned the outcome clearly'],
      improvements: ['Lead with the result'],
      next_drill: 'Tell me about a time you failed.',
    };
    fetchMock = installFetchMock([
      ...common,
      {
        path: '/api/conversations/conv-1',
        body: makeConversationDetail(conversation, [
          makeMessage({ id: 'u1', role: 'user', content: 'I led the migration.' }),
        ]),
      },
      {
        path: '/api/coach/sessions',
        body: [
          {
            id: 'session-1',
            persona_id: 'persona-vera',
            conversation_id: 'conv-1',
            scenario,
            created_at: '2026-01-15T10:00:00Z',
            completed_at: '2026-01-15T10:10:00Z',
            scorecard,
          },
        ],
      },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/practice/s/:id/review" element={<ReviewView />} />
          <Route path="/practice/s/:id" element={<div>Room marker</div>} />
          <Route path="/present/new" element={<div>Present marker</div>} />
        </Routes>
      </Providers>,
      { route: '/practice/s/conv-1/review' },
    );
    expect(await screen.findByRole('heading', { name: "You're getting clearer." })).toBeInTheDocument();
    expect(screen.getByText('3.6 / 5')).toBeInTheDocument();
    expect(screen.getByText(/Lead with the result/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try drill now' }));
    expect(await screen.findByText('Room marker')).toBeInTheDocument();
  });

  it('shows the inline feedback CTA after three user turns and scores into review', async () => {
    const scorecard = {
      scenario_id: 'interview',
      scenario_title: 'Job interview rehearsal',
      overall: 3.8,
      scores: [{ criterion: 'Structure', score: 4, evidence: 'Clear answer.' }],
      strengths: ['Clear structure'],
      improvements: ['Lead with the result'],
      next_drill: 'Tell me about a time you failed.',
    };
    const messages = [1, 2, 3].flatMap((index) => [
      makeMessage({ id: `u${index}`, role: 'user', content: `Answer ${index}` }),
      makeMessage({ id: `a${index}`, role: 'assistant', content: `Follow-up ${index}` }),
    ]);
    fetchMock = installFetchMock([
      ...common,
      { path: '/api/conversations/conv-1', body: makeConversationDetail(conversation, messages) },
      {
        path: '/api/coach/sessions',
        body: [
          {
            id: 'session-1',
            persona_id: 'persona-vera',
            conversation_id: 'conv-1',
            scenario,
            created_at: '2026-01-15T10:00:00Z',
            completed_at: null,
            scorecard: null,
          },
        ],
      },
      { method: 'POST', path: '/api/coach/conversations/conv-1/feedback', body: scorecard },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/practice/s/:id" element={<PracticeRoom />} />
          <Route path="/practice/s/:id/review" element={<div>Review marker</div>} />
        </Routes>
      </Providers>,
      { route: '/practice/s/conv-1' },
    );
    expect(await screen.findByText('Answer 1')).toBeInTheDocument();
    expect(screen.getByLabelText("Who's helping?")).toHaveValue('persona-vera');
    expect(screen.getByRole('button', { name: 'Hold to speak' })).toBeInTheDocument();
    expect(screen.getByText('You’ve had a few turns. Ready to see what worked and what to try next?')).toBeInTheDocument();
    const cta = screen.getAllByRole('button', { name: 'End & get feedback' })[0];
    await user.click(cta);
    expect(await screen.findByText('Review marker')).toBeInTheDocument();
    expect(fetchMock.calls.some((call) => call.url === '/api/coach/conversations/conv-1/feedback')).toBe(true);
  });

  it('turns a review into a clip script and carries the answer to Present', async () => {
    const scorecard = {
      scenario_id: 'interview',
      scenario_title: 'Job interview rehearsal',
      overall: 4.1,
      scores: [{ criterion: 'Structure', score: 4, evidence: 'I led the migration.' }],
      strengths: ['Owned the outcome'],
      improvements: ['Keep it short'],
      next_drill: 'Tell me about a failure.',
    };
    fetchMock = installFetchMock([
      ...common,
      {
        path: '/api/conversations/conv-1',
        body: makeConversationDetail(conversation, [
          makeMessage({ id: 'u1', role: 'user', content: 'I led the migration.' }),
        ]),
      },
      {
        path: '/api/coach/sessions',
        body: [
          {
            id: 'session-1',
            persona_id: 'persona-vera',
            conversation_id: 'conv-1',
            scenario,
            created_at: '2026-01-15T10:00:00Z',
            completed_at: '2026-01-15T10:10:00Z',
            scorecard,
          },
        ],
      },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/practice/s/:id/review" element={<ReviewView />} />
          <Route path="/present/new" element={<div>Present marker</div>} />
        </Routes>
      </Providers>,
      { route: '/practice/s/conv-1/review' },
    );
    expect(await screen.findByRole('heading', { name: 'That was strong.' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Turn into clip script' }));
    expect(await screen.findByText('Present marker')).toBeInTheDocument();
    const draft = window.localStorage.getItem('avatar.presentScriptDraft.v1');
    expect(draft).toContain('I led the migration.');
    expect(draft).toContain('Practice recap');
  });

  it('offers an enabled Hold to speak control when STT is available and keeps the composer draft', async () => {
    fetchMock = installFetchMock([
      ...common.filter((route) => route.path !== '/api/voice/status'),
      {
        path: '/api/voice/status',
        body: makeVoiceStatus({ configured: true, available: true, stt: true, tts: true }),
      },
      { path: '/api/conversations/conv-1', body: makeConversationDetail(conversation, []) },
      { path: '/api/coach/sessions', body: [] },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/practice/s/:id" element={<PracticeRoom />} />
        </Routes>
      </Providers>,
      { route: '/practice/s/conv-1' },
    );
    const mic = await screen.findByRole('button', { name: 'Hold to speak' });
    expect(mic).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Type instead' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Captions' })).toBeChecked();
    await user.type(screen.getByLabelText('Message Vera'), 'Half-written answer');
    await waitFor(() =>
      expect(window.localStorage.getItem('avatar.practiceDraft.conv-1')).toBe('Half-written answer'),
    );
  });

  it('shows a simple criteria trend across scored sessions on the review', async () => {
    const scorecard = {
      scenario_id: 'interview',
      scenario_title: 'Job interview rehearsal',
      overall: 4.0,
      scores: [{ criterion: 'Structure', score: 4, evidence: 'I led the migration.' }],
      strengths: ['Clear structure'],
      improvements: ['Lead with the result'],
      next_drill: 'Tell me about a failure.',
    };
    const earlier = {
      id: 'session-0',
      persona_id: 'persona-vera',
      conversation_id: 'conv-0',
      scenario,
      created_at: '2026-01-14T10:00:00Z',
      completed_at: '2026-01-14T10:10:00Z',
      scorecard: {
        ...scorecard,
        overall: 3.0,
        scores: [{ criterion: 'Structure', score: 3, evidence: 'Earlier answer.' }],
        created_at: '2026-01-14T10:10:00Z',
      },
    };
    fetchMock = installFetchMock([
      ...common,
      {
        path: '/api/conversations/conv-1',
        body: makeConversationDetail(conversation, [
          makeMessage({ id: 'u1', role: 'user', content: 'I led the migration.' }),
        ]),
      },
      {
        path: '/api/coach/sessions',
        body: [
          {
            id: 'session-1',
            persona_id: 'persona-vera',
            conversation_id: 'conv-1',
            scenario,
            created_at: '2026-01-15T10:00:00Z',
            completed_at: '2026-01-15T10:10:00Z',
            scorecard: { ...scorecard, created_at: '2026-01-15T10:10:00Z' },
          },
          earlier,
        ],
      },
    ]);
    renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/practice/s/:id/review" element={<ReviewView />} />
        </Routes>
      </Providers>,
      { route: '/practice/s/conv-1/review' },
    );
    expect(await screen.findByText('Trend across 2 scored sessions')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Structure trend' })).toBeInTheDocument();
    expect(screen.getByText('+1')).toBeInTheDocument();
  });

  it('starts the room with Real talk when the studio default is enabled', async () => {
    window.localStorage.setItem('avatar.realTalkDefault', '1');
    let sentBody: string | null = null;
    fetchMock = installFetchMock([
      ...common,
      { path: '/api/conversations/conv-1', body: makeConversationDetail(conversation, []) },
      { path: '/api/coach/sessions', body: [] },
      {
        method: 'POST',
        path: '/api/conversations/conv-1/messages',
        body: (request: RecordedRequest) => {
          sentBody = typeof request.body === 'string' ? request.body : null;
          return {
            conversation,
            user_message: makeMessage({ id: 'u1', role: 'user', content: 'Plain answer please' }),
            assistant_message: makeMessage({ id: 'a1', content: 'Plain reply' }),
            pending_action: null,
          };
        },
      },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/practice/s/:id" element={<PracticeRoom />} />
        </Routes>
      </Providers>,
      { route: '/practice/s/conv-1' },
    );
    const composer = await screen.findByLabelText('Message Vera');
    await user.type(composer, 'Plain answer please');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(sentBody).toContain('"out_of_character":true'));
  });
});
