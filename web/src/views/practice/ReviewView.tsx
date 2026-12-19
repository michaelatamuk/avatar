import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api';
import { listCoachSessions, scoreCoachConversation } from '../../api/coach';
import { CoachInlineFeedback } from '../../components/CoachInlineFeedback';
import { buildCoachClipScript, buildCoachFeedbackMessage } from '../../coachFeedback';
import { usePersonas } from '../../state/PersonasProvider';
import type { CoachScorecard, CoachSession } from '../../types';
import { Icon } from '../../ui/Icon';
import { buildCriteriaTrends, sparklinePoints } from './progress';

interface ReviewLocationState {
  scorecard?: CoachScorecard;
}

export function ReviewView() {
  const { id = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const initial = (location.state ?? {}) as ReviewLocationState;
  const [scorecard, setScorecard] = useState<CoachScorecard | null>(initial.scorecard ?? null);
  const { personas, activePersona } = usePersonas();
  const [history, setHistory] = useState<CoachSession[]>([]);
  const [personaId, setPersonaId] = useState<string | null>(null);
  const [lastAnswer, setLastAnswer] = useState<string | null>(null);
  const [loading, setLoading] = useState(!initial.scorecard);
  const [scoring, setScoring] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .conversation(id)
      .then((detail) => {
        if (cancelled) return;
        const userMessage = [...detail.messages].reverse().find((message) => message.role === 'user');
        setLastAnswer(userMessage?.content ?? null);
      })
      .catch(() => undefined);
    listCoachSessions()
      .then(async (sessions) => {
        if (cancelled) return;
        setHistory(sessions);
        const found = sessions.find((session) => session.conversation_id === id);
        if (found) setPersonaId(found.persona_id);
        if (initial.scorecard) return;
        if (found?.scorecard) {
          setScorecard(found.scorecard);
        } else {
          const fresh = await scoreCoachConversation(id);
          if (!cancelled) setScorecard(fresh);
        }
      })
      .catch(async (loadError: unknown) => {
        if (cancelled || initial.scorecard) return;
        try {
          const fresh = await scoreCoachConversation(id);
          if (!cancelled) setScorecard(fresh);
        } catch (scoreError) {
          if (!cancelled) {
            setError(
              scoreError instanceof Error
                ? scoreError.message
                : loadError instanceof Error
                  ? loadError.message
                  : 'Could not load feedback.',
            );
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function scoreAgain() {
    setScoring(true);
    setError(null);
    try {
      const fresh = await scoreCoachConversation(id);
      setScorecard(fresh);
    } catch (scoreError) {
      setError(scoreError instanceof Error ? scoreError.message : 'Could not score again.');
    } finally {
      setScoring(false);
    }
  }

  function returnToRoom(starterDraft: string) {
    navigate(`/practice/s/${id}`, { state: { starterDraft } });
  }

  const coachName =
    personas.find((persona) => persona.id === personaId)?.name ??
    activePersona?.name ??
    'your coach';

  const trends = scorecard
    ? buildCriteriaTrends(
        [
          ...history.filter(
            (session) => session.conversation_id !== id && session.scorecard,
          ),
          {
            id: `current-${id}`,
            persona_id: personaId ?? activePersona?.id ?? '',
            conversation_id: id,
            scenario: {
              id: scorecard.scenario_id,
              title: scorecard.scenario_title,
              description: '',
              level: '',
              role: '',
              rubric: [],
              starters: [],
            },
            created_at: scorecard.created_at ?? new Date().toISOString(),
            completed_at: scorecard.created_at ?? new Date().toISOString(),
            scorecard,
          },
        ],
        scorecard.scenario_id,
      )
    : [];

  return (
    <div className="practice-review practice-curtain-call">
      <header className="practice-room-header practice-review-topbar">
        <Link to="/practice" className="practice-back-link">
          <span aria-hidden="true">←</span> Practice
        </Link>
        <div className="practice-room-context">
          <p className="stage-kicker">
            <span className="stage-kicker-dot" aria-hidden="true" />
            Curtain call
          </p>
          <strong>{scorecard?.scenario_title || 'Practice review'}</strong>
          <span className="practice-room-session">Review</span>
        </div>
        <Link className="practice-again-link" to={`/practice/s/${id}`}>
          Practice again
        </Link>
      </header>

      {loading ? (
        <p className="field-hint">Loading your feedback…</p>
      ) : error && !scorecard ? (
        <p className="form-error" role="alert">{error}</p>
      ) : scorecard ? (
        <div className="review-stage">
          <div className="review-spotlight" aria-hidden="true" />
          <div className="review-curtain review-curtain-left" aria-hidden="true" />
          <div className="review-curtain review-curtain-right" aria-hidden="true" />
          <div className="review-poster">
            <CoachInlineFeedback
              scorecard={scorecard}
              personaName={coachName}
              busy={scoring}
              error={error}
              onTryDrill={() => returnToRoom(scorecard.next_drill || 'Give me another question.')}
              onAskAbout={() => returnToRoom(buildCoachFeedbackMessage(scorecard))}
              onTurnIntoClip={() => {
                const script = buildCoachClipScript(scorecard, lastAnswer);
                try {
                  window.localStorage.setItem('avatar.presentScriptDraft.v1', script);
                } catch {
                  // storage unavailable; the route state still carries the script
                }
                navigate('/present/new', { state: { script } });
              }}
              onScoreAgain={() => void scoreAgain()}
            />
          </div>
          <aside className="review-side">
            <section className="practice-overview-card review-progress-card" aria-label="Progress by criterion">
              <div className="review-progress-head">
                <span className="overview-glyph" aria-hidden="true">
                  <Icon name="sparkles" size={20} />
                </span>
                <h2>Progress by criterion</h2>
              </div>
              <div className="coach-inline-grid review-criteria">
                {scorecard.scores.map((item) => {
                  const previousScored = history
                    .filter(
                      (session) =>
                        session.conversation_id !== id &&
                        session.scenario.id === scorecard.scenario_id &&
                        session.scorecard &&
                        session.completed_at,
                    )
                    .sort((a, b) => (a.completed_at ?? '').localeCompare(b.completed_at ?? ''))
                    .pop();
                  const previous = previousScored?.scorecard?.scores.find(
                    (entry) => entry.criterion === item.criterion,
                  )?.score;
                  return (
                    <div key={item.criterion} className="practice-criterion">
                      <span className="field-label">{item.criterion}</span>
                      <div className="ui-progress-track" aria-hidden="true">
                        <div
                          className="ui-progress-fill"
                          style={{ width: `${Math.min(100, (item.score / 5) * 100)}%` }}
                        />
                      </div>
                      <span className="note-meta">
                        {item.score} / 5
                        {previous !== undefined
                          ? item.score > previous
                            ? ` · up from ${previous}`
                            : item.score < previous
                              ? ` · down from ${previous}`
                              : ` · same as ${previous}`
                          : ' · first scored session'}
                      </span>
                    </div>
                  );
                })}
              </div>
              {trends.length > 0 && (
                <div className="review-trends" aria-label="Trend across sessions">
                  <span className="field-label">
                    Trend across {Math.max(...trends.map((trend) => trend.points.length))}{' '}
                    scored session{Math.max(...trends.map((trend) => trend.points.length)) === 1 ? '' : 's'}
                  </span>
                  <div className="review-trend-list">
                    {trends.map((trend) => (
                      <div key={trend.criterion} className="review-trend-item">
                        <span className="review-trend-name">{trend.criterion}</span>
                        <svg
                          className="review-trend-spark"
                          viewBox="0 0 96 28"
                          role="img"
                          aria-label={`${trend.criterion} trend`}
                        >
                          <polyline
                            points={sparklinePoints(trend.points.map((point) => point.score))}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                        <span className="review-trend-delta">
                          {trend.delta === null
                            ? 'first scored'
                            : trend.delta > 0
                              ? `+${trend.delta}`
                              : trend.delta < 0
                                ? `${trend.delta}`
                                : 'same'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
            <div className="review-encore" aria-hidden="true">
              <span>Curtain call</span>
              <Icon name="sparkles" size={18} />
            </div>
          </aside>
        </div>
      ) : (
        <p className="field-hint">No feedback yet.</p>
      )}
    </div>
  );
}
