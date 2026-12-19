import { describe, expect, it } from 'vitest';
import { buildCoachClipScript, buildCoachFeedbackMessage, coachHeadline } from './coachFeedback';
import type { CoachScorecard } from './types';

const scorecard: CoachScorecard = {
  scenario_id: 'job-interview',
  scenario_title: 'Job interview rehearsal',
  overall: 3.6,
  scores: [
    { criterion: 'Structure', score: 4, evidence: 'I led the migration end to end.' },
    { criterion: 'Examples', score: 3, evidence: 'We cut onboarding time.' },
  ],
  strengths: ['Owned the outcome clearly'],
  improvements: ['Lead with the result'],
  next_drill: 'Tell me about a time you failed.',
  created_at: '2026-01-15T10:00:00Z',
};

describe('coachFeedback helpers', () => {
  it('derives an encouraging headline from the overall score', () => {
    expect(coachHeadline(scorecard)).toBe("You're getting clearer.");
    expect(coachHeadline({ ...scorecard, overall: 4.5 })).toBe('That was strong.');
    expect(coachHeadline({ ...scorecard, overall: 2 })).toBe('Good start — keep going.');
  });

  it('builds a feedback message with strengths, next step and drill', () => {
    const message = buildCoachFeedbackMessage(scorecard);
    expect(message).toContain('overall 3.6/5');
    expect(message).toContain('What worked: Owned the outcome clearly');
    expect(message).toContain('Try next: Lead with the result');
    expect(message).toContain('Next drill: Tell me about a time you failed.');
  });

  it('hands off the last answer or feedback summary into a clip script', () => {
    const withAnswer = buildCoachClipScript(scorecard, 'I led the migration end to end.');
    expect(withAnswer).toContain('I led the migration end to end.');
    expect(withAnswer).toContain('Practice recap: Job interview rehearsal.');
    expect(withAnswer).toContain('Next step: Tell me about a time you failed.');

    const summaryOnly = buildCoachClipScript(scorecard, null);
    expect(summaryOnly).toContain('What worked: Owned the outcome clearly.');
    expect(summaryOnly).not.toContain('\n\n');
    expect(buildCoachClipScript(null, '  Just my answer  ')).toBe('Just my answer');
    expect(buildCoachClipScript(null, null)).toBe('');
  });
});
