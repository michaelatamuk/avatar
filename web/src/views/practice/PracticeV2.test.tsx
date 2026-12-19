import { afterEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import {
  makeAuthStatus,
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
import { HomeView } from '../home/HomeView';
import { PracticeHome } from './PracticeHome';
import { PracticeRoom } from './PracticeRoom';
import { ReviewView } from './ReviewView';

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

const vera = makePersona({
  id: 'persona-vera',
  name: 'Vera',
  mode: 'coach',
  enabled_jobs: ['practice', 'talk'],
});
const conversation = makeConversation({
  id: 'conv-1',
  persona_id: 'persona-vera',
  mode: 'coach',
});
const scenario = {
  id: 'interview',
  title: 'Job interview rehearsal',
  description: 'Practise answering questions.',
  level: 'B1',
  role: 'Hiring manager',
  rubric: [{ id: 'structure', label: 'Structure', description: 'Clear answers.' }],
  starters: ['Tell me about yourself.'],
};
const plan = {
  id: 'plan-1',
  persona_id: 'persona-vera',
  goal_id: 'interview',
  label: 'Interview sprint',
  scenario_id: 'interview',
  topic: 'Product trainer role',
  focus_areas: ['Giving examples'],
  total_sessions: 7,
  completed_session_ids: ['conv-0'],
  completed_count: 1,
  status: 'active',
  confidence: null,
  reflection: '',
  next_drill: 'Tell me about a time you failed.',
  created_at: '2026-01-15T10:00:00Z',
  updated_at: '2026-01-15T10:00:00Z',
};
const scorecard = {
  scenario_id: 'interview',
  scenario_title: 'Job interview rehearsal',
  overall: 3.9,
  scores: [
    { criterion: 'Structure', score: 4, evidence: 'I led the migration.' },
    { criterion: 'Examples', score: 3, evidence: 'I described the rollout.' },
  ],
  strengths: ['Clear structure'],
  improvements: ['Lead with the result'],
  next_drill: 'Tell me about a time you failed.',
  created_at: '2026-01-15T10:10:00Z',
};
const progress = {
  plan,
  completed_sessions: 2,
  completion_rate: 0.286,
  criteria_trend: {
    Structure: [
      { conversation_id: 'conv-0', score: 3, at: '2026-01-14T10:00:00Z' },
      { conversation_id: 'conv-1', score: 4, at: '2026-01-15T10:10:00Z' },
    ],
    Examples: [
      { conversation_id: 'conv-0', score: 2, at: '2026-01-14T10:00:00Z' },
      { conversation_id: 'conv-1', score: 3, at: '2026-01-15T10:10:00Z' },
    ],
  },
  confidence: null,
  next_drill: 'Tell me about a time you failed.',
};

const common = [
  { path: '/api/auth/status', body: makeAuthStatus() },
  { path: '/api/meta', body: makeMeta() },
  { path: '/api/personas', body: [vera] },
  {
    path: '/api/voice/status',
    body: makeVoiceStatus({ configured: false, available: false }),
  },
  { path: '/api/voices', body: { voices: [], default_voice: 'default' } },
  { path: '/api/live/transport', body: { mode: 'websocket' } },
  { path: '/api/conversations', body: [conversation] },
  { path: '/api/tasks', body: [] },
];

describe('Practice v2 plan API, trend, confidence and reflection', () => {
  it('shows the active server plan on Home and Practice and starts a linked session', async () => {
    let startBody: unknown = null;
    fetchMock = installFetchMock([
      ...common,
      { path: '/api/presenter/jobs', body: [] },
      {
        path: '/api/egress/policy',
        body: { destinations: [], allowlist: [], enabled: false, redact_cloud: false, receipts: [] },
      },
      {
        path: '/api/egress/summary',
        body: {
          destinations: [],
          configured: [],
          allowlist: [],
          enabled: false,
          redact_cloud: false,
          receipts: [],
          local_only: true,
          mock: true,
        },
      },
      { path: /^\/api\/coach\/sessions$/, body: [] },
      { path: /^\/api\/coach\/plans$/, body: [plan] },
      {
        method: 'POST',
        path: /^\/api\/coach\/sessions$/,
        body: (request: RecordedRequest) => {
          startBody = request.body;
          return {
            session: {
              id: 'session-2',
              persona_id: 'persona-vera',
              conversation_id: 'conv-room',
              scenario,
              plan_id: 'plan-1',
              created_at: '2026-01-15T10:20:00Z',
              completed_at: null,
              scorecard: null,
            },
            conversation: { ...conversation, id: 'conv-room' },
            assistant_message: makeMessage({ id: 'm-open', content: 'Tell me about yourself.' }),
          };
        },
      },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/" element={<HomeView />} />
          <Route path="/practice" element={<PracticeHome />} />
          <Route path="/practice/s/:id" element={<div>Room marker</div>} />
        </Routes>
      </Providers>,
      { route: '/' },
    );
    expect(await screen.findByRole('region', { name: "Today's practice plan" })).toBeInTheDocument();
    expect(screen.getByText(/Skipping a day changes nothing/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open plan' })).toHaveAttribute('href', '/practice');

    await user.click(screen.getByRole('link', { name: 'Open plan' }));
    expect(
      await screen.findByRole('heading', { name: 'What are you getting ready for?' }),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Interview sprint/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Job interview/ }));
    await user.click(await screen.findByRole('button', { name: 'Start my first 5 minutes' }));
    expect(await screen.findByText('Room marker')).toBeInTheDocument();
    expect(String(startBody)).toContain('"plan_id":"plan-1"');
  });

  it('shows trend, confidence check-in, interview reflection and plan-linked drill', async () => {
    let confidenceBody: unknown = null;
    let reflectionBody: unknown = null;
    let drillBody: unknown = null;
    fetchMock = installFetchMock([
      ...common,
      {
        path: '/api/conversations/conv-1',
        body: makeConversationDetail(conversation, [
          makeMessage({ id: 'u1', role: 'user', content: 'I led the migration.' }),
        ]),
      },
      {
        path: /^\/api\/coach\/sessions$/,
        body: [
          {
            id: 'session-1',
            persona_id: 'persona-vera',
            conversation_id: 'conv-1',
            scenario,
            plan_id: 'plan-1',
            created_at: '2026-01-15T10:00:00Z',
            completed_at: '2026-01-15T10:10:00Z',
            scorecard,
          },
          {
            id: 'session-0',
            persona_id: 'persona-vera',
            conversation_id: 'conv-0',
            scenario,
            plan_id: 'plan-1',
            created_at: '2026-01-14T10:00:00Z',
            completed_at: '2026-01-14T10:10:00Z',
            scorecard: { ...scorecard, overall: 3.2, created_at: '2026-01-14T10:10:00Z' },
          },
        ],
      },
      { path: /^\/api\/coach\/plans$/, body: [plan] },
      { path: /^\/api\/coach\/plans\/plan-1\/progress$/, body: progress },
      {
        method: 'POST',
        path: /^\/api\/coach\/plans\/plan-1\/confidence$/,
        body: (request: RecordedRequest) => {
          confidenceBody = request.body;
          return { ...progress, confidence: 4, plan: { ...plan, confidence: 4 } };
        },
      },
      {
        method: 'PATCH',
        path: /^\/api\/coach\/plans\/plan-1$/,
        body: (request: RecordedRequest) => {
          reflectionBody = request.body;
          return { ...plan, reflection: 'Lead with the result.' };
        },
      },
      {
        method: 'POST',
        path: /^\/api\/coach\/sessions$/,
        body: (request: RecordedRequest) => {
          drillBody = request.body;
          return {
            session: {
              id: 'session-2',
              persona_id: 'persona-vera',
              conversation_id: 'conv-2',
              scenario,
              plan_id: 'plan-1',
              created_at: '2026-01-15T10:20:00Z',
              completed_at: null,
              scorecard: null,
            },
            conversation: { ...conversation, id: 'conv-2' },
            assistant_message: makeMessage({ id: 'm-open', content: 'Tell me about yourself.' }),
          };
        },
      },
    ]);
    const { user } = renderWithProviders(
      <Providers>
        <Routes>
          <Route path="/practice/s/:id/review" element={<ReviewView />} />
          <Route path="/practice/s/:id" element={<PracticeRoom />} />
        </Routes>
      </Providers>,
      { route: '/practice/s/conv-1/review' },
    );
    const card = await screen.findByRole('region', { name: 'Confidence and reflection' });
    expect(
      within(card).getByText(/Average score is up 1 across 2 sessions/),
    ).toBeInTheDocument();
    const confidenceGroup = within(card).getByRole('group', { name: 'Confidence check-in' });
    await user.click(within(confidenceGroup).getByRole('button', { name: '4' }));
    await waitFor(() => expect(fetchMock!.calls.some((call) => call.method === 'POST' && call.url === '/api/coach/plans/plan-1/confidence')).toBe(true));
    expect(String(confidenceBody)).toContain('"confidence":4');
    expect(await within(card).findByText('You rated your confidence 4 of 5.')).toBeInTheDocument();

    const reflection = within(card).getByLabelText('Post-interview reflection');
    await user.type(reflection, 'Lead with the result.');
    await user.click(within(card).getByRole('button', { name: 'Save reflection' }));
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.method === 'PATCH' && call.url === '/api/coach/plans/plan-1')).toBe(true),
    );
    expect(String(reflectionBody)).toContain('Lead with the result.');
    expect(await within(card).findByText('Reflection saved.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try drill now' }));
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.method === 'POST' && call.url === '/api/coach/sessions')).toBe(true),
    );
    expect(String(drillBody)).toContain('"plan_id":"plan-1"');
    expect(await screen.findByRole('heading', { name: 'Vera' })).toBeInTheDocument();
  });

  it('shows inline memory proposals after coach replies and accepts, edits or dismisses them', async () => {
    const candidates = [
      {
        id: 'cand-1',
        persona_id: 'persona-vera',
        content: 'Prefers concrete examples before theory.',
        source_quote: 'Give me examples.',
        status: 'pending',
        created_at: '2026-01-15T10:00:00Z',
      },
      {
        id: 'cand-2',
        persona_id: 'persona-vera',
        content: 'Preparing for a product trainer interview.',
        source_quote: 'Product trainer interview.',
        status: 'pending',
        created_at: '2026-01-15T10:01:00Z',
      },
      {
        id: 'cand-3',
        persona_id: 'persona-vera',
        content: 'Likes short answers.',
        source_quote: 'Keep it short.',
        status: 'pending',
        created_at: '2026-01-15T10:02:00Z',
      },
    ];
    let acceptedBody: unknown = null;
    fetchMock = installFetchMock([
      ...common,
      {
        path: '/api/conversations/conv-1',
        body: makeConversationDetail(conversation, [
          makeMessage({ id: 'u1', role: 'user', content: 'Give me examples.' }),
          makeMessage({ id: 'a1', role: 'assistant', content: 'Sure - here is one.' }),
        ]),
      },
      { path: /^\/api\/coach\/sessions$/, body: [] },
      { path: /^\/api\/personas\/persona-vera\/memories$/, body: [] },
      { path: /^\/api\/personas\/persona-vera\/memory-candidates$/, body: candidates },
      {
        method: 'POST',
        path: /^\/api\/personas\/persona-vera\/memory-candidates\/cand-1\/accept$/,
        body: (request: RecordedRequest) => {
          acceptedBody = request.body;
          return {
            id: 'mem-1',
            persona_id: 'persona-vera',
            content: 'Prefers concrete examples before theory.',
            created_at: '2026-01-15T10:02:00Z',
          };
        },
      },
      {
        method: 'POST',
        path: /^\/api\/personas\/persona-vera\/memory-candidates\/cand-2\/accept$/,
        body: (request: RecordedRequest) => {
          acceptedBody = request.body;
          return {
            id: 'mem-2',
            persona_id: 'persona-vera',
            content: 'Prefers concrete examples first.',
            created_at: '2026-01-15T10:02:00Z',
          };
        },
      },
      {
        method: 'DELETE',
        path: /^\/api\/personas\/persona-vera\/memory-candidates\/cand-3$/,
        status: 204,
        body: undefined,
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
    const card = await screen.findByRole('region', { name: 'Memory proposal' });
    expect(within(card).getByText('Prefers concrete examples before theory.')).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Things Vera remembers' }));
    expect(await screen.findByRole('dialog', { name: 'Vera remembers' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(within(card).getByRole('button', { name: 'Accept' }));
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.method === 'POST' && call.url.includes('/memory-candidates/cand-1/accept'))).toBe(true),
    );
    expect(String(acceptedBody)).not.toContain('Prefers concrete examples first.');
    expect(await screen.findByText("Saved to Vera's memory")).toBeInTheDocument();
    expect(await within(card).findByText('Preparing for a product trainer interview.')).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'Edit' }));
    const editField = within(card).getByLabelText('Edit before saving');
    await user.clear(editField);
    await user.type(editField, 'Prefers concrete examples first.');
    await user.click(within(card).getByRole('button', { name: 'Save edited memory' }));
    await waitFor(() =>
      expect(fetchMock!.calls.filter((call) => call.method === 'POST' && call.url.includes('/memory-candidates/cand-2/accept')).length).toBe(1),
    );
    expect(String(acceptedBody)).toContain('Prefers concrete examples first.');
    expect(await within(card).findByText('Likes short answers.')).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'No' }));
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.method === 'DELETE' && call.url.includes('/memory-candidates/cand-3'))).toBe(true),
    );
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Memory proposal' })).not.toBeInTheDocument(),
    );
  });
});
