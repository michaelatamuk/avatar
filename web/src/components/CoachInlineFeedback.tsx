import { coachHeadline } from '../coachFeedback';
import type { CoachScorecard } from '../types';

interface CoachInlineFeedbackProps {
  scorecard: CoachScorecard;
  personaName: string;
  busy?: boolean;
  error?: string | null;
  onTryDrill: () => void;
  onAskAbout: () => void;
  onTurnIntoClip: () => void;
  onScoreAgain: () => void;
}

export function CoachInlineFeedback({
  scorecard,
  personaName,
  busy = false,
  error = null,
  onTryDrill,
  onAskAbout,
  onTurnIntoClip,
  onScoreAgain,
}: CoachInlineFeedbackProps) {
  const evidenceQuotes = scorecard.scores
    .filter((item) => item.evidence.trim().length > 0)
    .slice(0, 2);
  return (
    <section className="coach-inline-card" aria-label="Practice feedback">
      <p className="eyebrow">Practice feedback</p>
      <div className="coach-inline-head">
        <h3>{coachHeadline(scorecard)}</h3>
        <span className="coach-inline-score">{scorecard.overall} / 5</span>
      </div>
      <div className="coach-inline-grid">
        <div>
          <span className="field-label">What worked</span>
          {scorecard.strengths.length > 0 && (
            <ul className="score-bullets">
              {scorecard.strengths.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          {evidenceQuotes.map((item) => (
            <blockquote key={item.criterion} className="coach-inline-quote">
              “{item.evidence}”
              <span>{item.criterion}</span>
            </blockquote>
          ))}
        </div>
        <div>
          <span className="field-label">Try next</span>
          {scorecard.improvements.length > 0 && (
            <ul className="score-bullets">
              {scorecard.improvements.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          {scorecard.next_drill && (
            <p className="score-drill">
              <strong>Next drill:</strong> {scorecard.next_drill}
            </p>
          )}
        </div>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="coach-inline-actions">
        <button
          type="button"
          className="primary-button"
          onClick={onTryDrill}
          disabled={busy || !scorecard.next_drill}
        >
          {scorecard.next_drill ? 'Try drill now' : 'No drill suggested'}
        </button>
        <button type="button" className="ghost-button" onClick={onAskAbout} disabled={busy}>
          Ask {personaName} about this
        </button>
        <button type="button" className="ghost-button" onClick={onTurnIntoClip} disabled={busy}>
          Turn into clip script
        </button>
        <button type="button" className="text-button" onClick={onScoreAgain} disabled={busy}>
          {busy ? 'Scoring…' : 'Score again'}
        </button>
      </div>
    </section>
  );
}
