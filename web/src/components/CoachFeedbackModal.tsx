import { useEffect, useState } from 'react';
import { api } from '../api';
import { formatTime } from '../format';
import type { CoachScorecard, CoachSession, Persona } from '../types';

interface CoachFeedbackModalProps {
  persona: Persona;
  conversationId: string | null;
  onClose: () => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function ScorecardView({ scorecard }: { scorecard: CoachScorecard }) {
  return (
    <div className="scorecard">
      <div className="scorecard-head">
        <div>
          <p className="eyebrow">Scorecard · {scorecard.scenario_title || scorecard.scenario_id}</p>
          <h3>Overall {scorecard.overall} / 5</h3>
        </div>
        <span className="scorecard-overall" aria-hidden="true">
          {scorecard.overall}
        </span>
      </div>
      <ul className="score-list">
        {scorecard.scores.map((item) => (
          <li key={item.criterion} className="score-item">
            <div className="score-row">
              <span className="score-label">{item.criterion}</span>
              <span className="score-value">{item.score} / 5</span>
            </div>
            <div className="score-bar" aria-hidden="true">
              <span style={{ width: `${(item.score / 5) * 100}%` }} />
            </div>
            {item.evidence && <p className="score-evidence">“{item.evidence}”</p>}
          </li>
        ))}
      </ul>
      <div className="scorecard-grid">
        {scorecard.strengths.length > 0 && (
          <div>
            <span className="field-label">What worked</span>
            <ul className="score-bullets">
              {scorecard.strengths.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}
        {scorecard.improvements.length > 0 && (
          <div>
            <span className="field-label">Try next</span>
            <ul className="score-bullets">
              {scorecard.improvements.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {scorecard.next_drill && (
        <p className="score-drill">
          <strong>Next drill:</strong> {scorecard.next_drill}
        </p>
      )}
    </div>
  );
}

export function CoachFeedbackModal({ persona, conversationId, onClose }: CoachFeedbackModalProps) {
  const [sessions, setSessions] = useState<CoachSession[]>([]);
  const [scorecard, setScorecard] = useState<CoachScorecard | null>(null);
  const [loading, setLoading] = useState(true);
  const [scoring, setScoring] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const items = await api.coachSessions(persona.id);
      setSessions(items);
      const current = items.find((item) => item.conversation_id === conversationId);
      if (current?.scorecard) setScorecard(current.scorecard);
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose]);

  async function requestFeedback() {
    if (!conversationId) return;
    setScoring(true);
    setError(null);
    try {
      const result = await api.coachFeedback(conversationId);
      setScorecard(result);
      setSessions((previous) =>
        previous.map((item) =>
          item.conversation_id === conversationId
            ? { ...item, scorecard: result, completed_at: result.created_at ?? item.completed_at }
            : item,
        ),
      );
    } catch (scoreError) {
      setError(errorMessage(scoreError));
    } finally {
      setScoring(false);
    }
  }

  const history = sessions.filter(
    (item) => item.scorecard && item.conversation_id !== conversationId,
  );

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal coach-modal" role="dialog" aria-modal="true" aria-labelledby="coach-title">
        <div className="modal-head">
          <div>
            <p className="eyebrow">Coach · practice &amp; feedback</p>
            <h2 id="coach-title">Feedback for {persona.name}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <p className="field-hint">
          Finish a little practice, then ask for an evidence-based scorecard. Scores use the
          active scenario&apos;s rubric and quote what you actually said.
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {scorecard ? (
          <ScorecardView scorecard={scorecard} />
        ) : (
          <p className="field-hint">
            {conversationId
              ? 'No scorecard for this conversation yet. Practise at least one reply, then score it.'
              : 'Open a conversation and start a coach scenario to get feedback.'}
          </p>
        )}
        <div className="coach-actions">
          <button
            type="button"
            className="primary-button"
            onClick={() => void requestFeedback()}
            disabled={!conversationId || scoring}
          >
            {scoring ? 'Scoring…' : scorecard ? 'Score again' : 'Score this practice'}
          </button>
        </div>
        <section className="coach-history">
          <span className="field-label">Progress history</span>
          {loading ? (
            <p className="field-hint">Loading history…</p>
          ) : history.length === 0 ? (
            <p className="field-hint">
              Completed sessions for {persona.name} will appear here so you can see progress.
            </p>
          ) : (
            <ul className="history-list">
              {history.map((item) => (
                <li key={item.id} className="history-item">
                  <details>
                    <summary>
                      <span>{item.scenario.title}</span>
                      <span className="note-meta">
                        {item.completed_at ? formatTime(item.completed_at) : ''} · overall{' '}
                        {item.scorecard?.overall ?? '–'}/5
                      </span>
                    </summary>
                    {item.scorecard && <ScorecardView scorecard={item.scorecard} />}
                  </details>
                </li>
              ))}
            </ul>
          )}
        </section>
        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
