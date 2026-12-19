import type { CoachScorecard } from './types';

export function coachHeadline(scorecard: CoachScorecard): string {
  if (scorecard.overall >= 4) return 'That was strong.';
  if (scorecard.overall >= 3) return "You're getting clearer.";
  return 'Good start — keep going.';
}

export function buildCoachFeedbackMessage(scorecard: CoachScorecard): string {
  const strengths = scorecard.strengths.slice(0, 2).join('; ') || 'none noted';
  const improvements = scorecard.improvements.slice(0, 2).join('; ') || 'keep practising';
  return [
    `Here is my latest practice feedback for "${scorecard.scenario_title || scorecard.scenario_id}" (overall ${scorecard.overall}/5).`,
    `What worked: ${strengths}.`,
    `Try next: ${improvements}.`,
    scorecard.next_drill ? `Next drill: ${scorecard.next_drill}` : '',
    'Can you explain the single most useful thing to change before my next attempt?',
  ]
    .filter(Boolean)
    .join(' ');
}

export function buildCoachClipScript(
  scorecard: CoachScorecard | null,
  lastUserAnswer?: string | null,
): string {
  const answer = lastUserAnswer?.trim() ?? '';
  if (scorecard) {
    const focus = scorecard.next_drill?.trim() || scorecard.improvements[0]?.trim() || '';
    const recap = [
      scorecard.scenario_title ? `Practice recap: ${scorecard.scenario_title}.` : 'Practice recap.',
      scorecard.strengths[0] ? `What worked: ${scorecard.strengths[0]}.` : '',
      focus ? `Next step: ${focus}.` : '',
    ]
      .filter(Boolean)
      .join(' ');
    if (answer) return `${answer}\n\n${recap}`.slice(0, 2000);
    return recap.slice(0, 2000);
  }
  return answer.slice(0, 2000);
}
