import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { CoachInlineFeedback } from './CoachInlineFeedback';
import { renderWithProviders } from '../test/render';
import type { CoachScorecard } from '../types';

const scorecard: CoachScorecard = {
  scenario_id: 'job-interview',
  scenario_title: 'Job interview rehearsal',
  overall: 3.6,
  scores: [{ criterion: 'Structure', score: 4, evidence: 'I led the migration end to end.' }],
  strengths: ['Owned the outcome clearly'],
  improvements: ['Lead with the result'],
  next_drill: 'Tell me about a time you failed.',
};

describe('CoachInlineFeedback', () => {
  it('shows headline, score, quotes, next drill and actions', async () => {
    const onTryDrill = vi.fn();
    const onAskAbout = vi.fn();
    const onTurnIntoClip = vi.fn();
    const onScoreAgain = vi.fn();
    const { user } = renderWithProviders(
      <CoachInlineFeedback
        scorecard={scorecard}
        personaName="Vera"
        onTryDrill={onTryDrill}
        onAskAbout={onAskAbout}
        onTurnIntoClip={onTurnIntoClip}
        onScoreAgain={onScoreAgain}
      />,
    );
    expect(screen.getByRole('heading', { name: "You're getting clearer." })).toBeInTheDocument();
    expect(screen.getByText('3.6 / 5')).toBeInTheDocument();
    expect(screen.getByText(/I led the migration end to end/)).toBeInTheDocument();
    expect(screen.getByText(/Tell me about a time you failed/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try drill now' }));
    await user.click(screen.getByRole('button', { name: 'Ask Vera about this' }));
    await user.click(screen.getByRole('button', { name: 'Turn into clip script' }));
    await user.click(screen.getByRole('button', { name: 'Score again' }));
    expect(onTryDrill).toHaveBeenCalledTimes(1);
    expect(onAskAbout).toHaveBeenCalledTimes(1);
    expect(onTurnIntoClip).toHaveBeenCalledTimes(1);
    expect(onScoreAgain).toHaveBeenCalledTimes(1);
  });
});
