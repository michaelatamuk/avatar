import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api';
import {
  coachPlanProgress,
  listCoachPlans,
  listCoachSessions,
  recordPlanConfidence,
  scoreCoachConversation,
  startCoachSession,
  updateCoachPlan,
} from '../../api/coach';
import { CoachInlineFeedback } from '../../components/CoachInlineFeedback';
import { buildCoachClipScript, buildCoachFeedbackMessage } from '../../coachFeedback';
import { usePersonas } from '../../state/PersonasProvider';
import type { CoachPlanProgress, CoachScorecard, CoachSession } from '../../types';
import { Icon } from '../../ui/Icon';
import { Button } from '../../ui/primitives';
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
  const [planProgress, setPlanProgress] = useState<CoachPlanProgress | null>(null);
  const [confidenceBusy, setConfidenceBusy] = useState(false);
  const [reflection, setReflection] = useState('');
  const [reflectionDirty, setReflectionDirty] = useState(false);
  const [reflectionBusy, setReflectionBusy] = useState(false);
  const [reflectionSaved, setReflectionSaved] = useState<string | null>(null);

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

  useEffect(() => {
    if (!personaId) return undefined;
    let cancelled = false;
    listCoachPlans(personaId)
      .then(async (plans) => {
        if (cancelled) return;
        const chosen = plans.find((item) => item.status === 'active') ?? plans[0];
        if (!chosen) return;
        const progress = await coachPlanProgress(chosen.id);
        if (cancelled) return;
        setPlanProgress(progress);
        if (!reflectionDirty) {
          setReflection(progress.plan.reflection ?? '');
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personaId, scorecard?.created_at]);

  async function saveConfidence(value: number) {
    if (!planProgress || confidenceBusy) return;
    setConfidenceBusy(true);
    try {
      const next = await recordPlanConfidence(planProgress.plan.id, value);
      setPlanProgress(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save your confidence check-in.');
    } finally {
      setConfidenceBusy(false);
    }
  }

  async function saveReflection() {
    if (!planProgress || reflectionBusy) return;
    setReflectionBusy(true);
    setReflectionSaved(null);
    try {
      const updated = await updateCoachPlan(planProgress.plan.id, {
        reflection: reflection.trim(),
      });
      setPlanProgress({ ...planProgress, plan: updated });
      setReflectionDirty(false);
      setReflectionSaved('Reflection saved.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save your reflection.');
    } finally {
      setReflectionBusy(false);
    }
  }

  function trendSummary(progress: CoachPlanProgress): string | null {
    const rows = Object.values(progress.criteria_trend).filter((list) => list.length >= 2);
    if (rows.length === 0) return null;
    const first = rows.reduce((sum, list) => sum + list[0].score, 0) / rows.length;
    const last = rows.reduce((sum, list) => sum + list[list.length - 1].score, 0) / rows.length;
    const delta = Math.round((last - first) * 10) / 10;
    if (delta > 0) return `Average score is up ${delta} across ${progress.completed_sessions} sessions.`;
    if (delta < 0) return `Average score moved ${delta} across ${progress.completed_sessions} sessions.`;
    return `Average score is holding steady across ${progress.completed_sessions} sessions.`;
  }

  async function tryDrill() {
    if (!scorecard) return;
    const drill = scorecard.next_drill || 'Give me another question.';
    const planId = planProgress?.plan?.id;
    if (planId && personaId) {
      try {
        const started = await startCoachSession(personaId, scorecard.scenario_id, undefined, planId);
        navigate(`/practice/s/${started.conversation.id}`, {
          state: { starterDraft: drill, session: started.session },
        });
        return;
      } catch {
        // Fall back to the current room when a new linked session cannot start.
      }
    }
    returnToRoom(drill);
  }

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
              onTryDrill={() => void tryDrill()}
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
            {planProgress && (
              <section className="practice-overview-card review-clarity-card" aria-label="Confidence and reflection">
                <div className="review-progress-head">
                  <span className="overview-glyph" aria-hidden="true">
                    <Icon name="sparkles" size={20} />
                  </span>
                  <h2>Confidence &amp; reflection</h2>
                </div>
                <p className="field-hint">
                  {planProgress.completed_sessions} of {planProgress.plan.total_sessions} sessions done.
                  {trendSummary(planProgress) ? ` ${trendSummary(planProgress)}` : ' Finish another session to see your trend.'}
                </p>
                <div className="review-confidence" role="group" aria-label="Confidence check-in">
                  <span className="field-label">How confident do you feel now?</span>
                  <div className="review-confidence-buttons">
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button
                        key={value}
                        type="button"
                        className="review-confidence-button"
                        aria-pressed={(planProgress.confidence ?? null) === value}
                        disabled={confidenceBusy}
                        onClick={() => void saveConfidence(value)}
                      >
                        {value}
                      </button>
                    ))}
                  </div>
                  <span className="note-meta">
                    {planProgress.confidence
                      ? `You rated your confidence ${planProgress.confidence} of 5.`
                      : 'Optional check-in: pick 1 to 5.'}
                  </span>
                </div>
                {scorecard.scenario_id === 'interview' && (
                  <label className="field review-reflection">
                    <span className="field-label">Post-interview reflection</span>
                    <textarea
                      value={reflection}
                      onChange={(event) => {
                        setReflection(event.target.value);
                        setReflectionDirty(true);
                      }}
                      rows={2}
                      maxLength={2000}
                      placeholder="What would you do differently next time?"
                    />
                    <div className="persona-action-row">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={reflectionBusy || !reflectionDirty}
                        onClick={() => void saveReflection()}
                      >
                        {reflectionBusy ? 'Saving...' : 'Save reflection'}
                      </Button>
                      {reflectionSaved && (
                        <span className="note-meta" role="status">
                          {reflectionSaved}
                        </span>
                      )}
                    </div>
                  </label>
                )}
              </section>
            )}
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
