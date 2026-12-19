import { describe, expect, it } from 'vitest';
import type { CoachScorecard, CoachSession } from '../../types';
import { makeCoachScenario } from '../../test/fixtures';
import { buildCriteriaTrends, sparklinePoints } from './progress';

function scoredSession(
  id: string,
  completed_at: string,
  scores: { criterion: string; score: number }[],
): CoachSession {
  const scorecard: CoachScorecard = {
    scenario_id: 'interview',
    scenario_title: 'Job interview rehearsal',
    overall: scores.reduce((sum, item) => sum + item.score, 0) / scores.length,
    scores: scores.map((item) => ({ ...item, evidence: '' })),
    strengths: [],
    improvements: [],
    next_drill: '',
  };
  return {
    id,
    persona_id: 'persona-vera',
    conversation_id: `conv-${id}`,
    scenario: makeCoachScenario({ id: 'interview', title: 'Job interview rehearsal' }),
    created_at: completed_at,
    completed_at,
    scorecard,
  };
}

describe('practice progress trends', () => {
  it('aggregates per-criterion points in chronological order and computes deltas', () => {
    const sessions: CoachSession[] = [
      scoredSession('s2', '2026-01-16T10:00:00Z', [
        { criterion: 'Structure', score: 4 },
        { criterion: 'Examples', score: 3 },
      ]),
      scoredSession('s1', '2026-01-15T10:00:00Z', [
        { criterion: 'Structure', score: 3 },
        { criterion: 'Examples', score: 3 },
      ]),
      {
        id: 's3',
        persona_id: 'persona-vera',
        conversation_id: 'conv-s3',
        scenario: makeCoachScenario({ id: 'interview' }),
        created_at: '2026-01-17T10:00:00Z',
        completed_at: null,
        scorecard: null,
      },
    ];
    const trends = buildCriteriaTrends(sessions, 'interview');
    const structure = trends.find((item) => item.criterion === 'Structure')!;
    expect(structure.points.map((point) => point.sessionId)).toEqual(['s1', 's2']);
    expect(structure.latest).toBe(4);
    expect(structure.previous).toBe(3);
    expect(structure.delta).toBe(1);
    const examples = trends.find((item) => item.criterion === 'Examples')!;
    expect(examples.delta).toBe(0);
  });

  it('caps trend history and filters by scenario', () => {
    const sessions = Array.from({ length: 10 }, (_, index) =>
      scoredSession(
        `s${index}`,
        `2026-01-${String(index + 1).padStart(2, '0')}T10:00:00Z`,
        [{ criterion: 'Structure', score: (index % 5) + 1 }],
      ),
    );
    const other: CoachSession = {
      ...scoredSession('other', '2026-01-20T10:00:00Z', [{ criterion: 'Structure', score: 5 }]),
      scenario: makeCoachScenario({ id: 'other-scenario' }),
    };
    const trends = buildCriteriaTrends([...sessions, other], 'interview', 4);
    expect(trends[0].points).toHaveLength(4);
    expect(trends[0].points[3].sessionId).toBe('s9');
  });

  it('renders sparkline coordinates for one or many points', () => {
    expect(sparklinePoints([])).toBe('');
    expect(sparklinePoints([3])).toContain('0,');
    expect(sparklinePoints([1, 5]).split(' ')).toHaveLength(2);
  });
});
