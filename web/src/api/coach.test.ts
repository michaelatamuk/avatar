import { afterEach, describe, expect, it } from 'vitest';
import { installFetchMock, type FetchMock } from '../test/fetchMock';
import { makeCoachScenario, makeConversation, makeMessage } from '../test/fixtures';
import type { CoachScorecard, CoachSession } from '../types';
import {
  listCoachScenarios,
  listCoachSessions,
  scoreCoachConversation,
  startCoachSession,
} from './coach';

const scorecard: CoachScorecard = {
  scenario_id: 'interview',
  scenario_title: 'Job interview rehearsal',
  overall: 3.5,
  scores: [{ criterion: 'Structure', score: 4, evidence: 'I led the migration.' }],
  strengths: ['Clear ownership'],
  improvements: ['Lead with the result'],
  next_drill: 'Tell me about a failure.',
};

const session: CoachSession = {
  id: 'session-1',
  persona_id: 'persona-vera',
  conversation_id: 'conv-1',
  scenario: makeCoachScenario({ id: 'interview', title: 'Job interview rehearsal' }),
  created_at: '2026-01-15T10:00:00Z',
  completed_at: null,
  scorecard: null,
};

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

describe('api/coach', () => {
  it('lists scenarios and sessions with optional persona filter', async () => {
    fetchMock = installFetchMock([
      { path: '/api/coach/scenarios', body: [makeCoachScenario()] },
      { path: '/api/coach/sessions', body: [session] },
    ]);
    expect(await listCoachScenarios()).toHaveLength(1);
    expect(await listCoachSessions('persona-vera')).toEqual([session]);
    expect(fetchMock.calls[1].url).toBe('/api/coach/sessions?persona_id=persona-vera');
  });

  it('starts a session and scores a conversation', async () => {
    fetchMock = installFetchMock([
      {
        method: 'POST',
        path: '/api/coach/sessions',
        body: {
          session,
          conversation: makeConversation({ id: 'conv-1', persona_id: 'persona-vera', mode: 'coach' }),
          assistant_message: makeMessage({ content: 'Tell me about yourself.' }),
        },
      },
      { method: 'POST', path: '/api/coach/conversations/conv-1/feedback', body: scorecard },
    ]);
    const started = await startCoachSession('persona-vera', 'interview');
    expect(started.session.id).toBe('session-1');
    expect(JSON.parse(String(fetchMock.calls[0].body))).toEqual({
      persona_id: 'persona-vera',
      scenario_id: 'interview',
    });
    expect(await scoreCoachConversation('conv-1')).toEqual(scorecard);
  });
});
