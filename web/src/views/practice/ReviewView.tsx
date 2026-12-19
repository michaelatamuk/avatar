import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api';
import { listCoachSessions, scoreCoachConversation } from '../../api/coach';
import { CoachInlineFeedback } from '../../components/CoachInlineFeedback';
import { buildCoachClipScript, buildCoachFeedbackMessage } from '../../coachFeedback';
import { usePersonas } from '../../state/PersonasProvider';
import type { CoachScorecard, CoachSession } from '../../types';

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

  return (
    <div className="practice-review">
      <header className="practice-room-header">
        <Link to="/practice" className="text-button">← Practice</Link>
        <div className="practice-room-context">
          <strong>{scorecard?.scenario_title || 'Practice review'}</strong>
          <span className="note-meta">Review</span>
        </div>
        <Link className="text-button" to={`/practice/s/${id}`}>Practice again</Link>
      </header>

      {loading ? (
        <p className="field-hint">Loading your feedback…</p>
      ) : error && !scorecard ? (
        <p className="form-error" role="alert">{error}</p>
      ) : scorecard ? (
        <>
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
          <section className="practice-overview-card" aria-label="Progress by criterion">
            <h2>Progress by criterion</h2>
            <div className="coach-inline-grid">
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
          </section>
        </>
      ) : (
        <p className="field-hint">No feedback yet.</p>
      )}
    </div>
  );
}
