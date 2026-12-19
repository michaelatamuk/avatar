import type { CoachSession } from '../../types';

export interface TrendPoint {
  sessionId: string;
  date: string;
  score: number;
}

export interface CriterionTrend {
  criterion: string;
  points: TrendPoint[];
  latest: number;
  previous: number | null;
  delta: number | null;
}

/**
 * Builds simple per-criterion trends from completed scorecards (no streaks, no leaderboards).
 * Points are chronological and capped to the latest eight scored sessions for each criterion.
 */
export function buildCriteriaTrends(
  sessions: CoachSession[],
  scenarioId?: string | null,
  limit = 8,
): CriterionTrend[] {
  const scored = sessions
    .filter((session) => Boolean(session.scorecard) && Boolean(session.completed_at || session.created_at))
    .filter((session) => !scenarioId || session.scenario.id === scenarioId)
    .slice()
    .sort((a, b) =>
      (a.completed_at ?? a.created_at).localeCompare(b.completed_at ?? b.created_at),
    );
  const byCriterion = new Map<string, TrendPoint[]>();
  for (const session of scored) {
    const scorecard = session.scorecard;
    if (!scorecard) continue;
    for (const score of scorecard.scores) {
      const points = byCriterion.get(score.criterion) ?? [];
      points.push({
        sessionId: session.id,
        date: session.completed_at ?? session.created_at,
        score: score.score,
      });
      byCriterion.set(score.criterion, points);
    }
  }
  return Array.from(byCriterion.entries()).map(([criterion, allPoints]) => {
    const points = allPoints.slice(-Math.max(2, limit));
    const latest = points[points.length - 1]?.score ?? 0;
    const previous = points.length > 1 ? points[points.length - 2].score : null;
    return {
      criterion,
      points,
      latest,
      previous,
      delta: previous === null ? null : latest - previous,
    };
  });
}

export function sparklinePoints(points: number[], width = 96, height = 28): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `0,${height / 2} ${width},${height / 2}`;
  const max = 5;
  const step = width / (points.length - 1);
  return points
    .map((score, index) => {
      const x = Math.round(index * step * 10) / 10;
      const y = Math.round((height - (Math.max(0, Math.min(max, score)) / max) * (height - 4) - 2) * 10) / 10;
      return `${x},${y}`;
    })
    .join(' ');
}
