import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { listCoachSessions, startCoachSession } from '../../api/coach';
import { formatTime } from '../../format';
import { PersonaPicker } from '../../shell/PersonaPicker';
import { personaRoleLabel } from '../../shell/personaRole';
import { useConversations } from '../../state/ConversationsProvider';
import { usePersonas } from '../../state/PersonasProvider';
import type { CoachSession } from '../../types';
import { Button } from '../../ui/primitives';
import {
  HARDEST_PARTS,
  PRACTICE_GOALS,
  goalForId,
  loadPracticePlan,
  savePracticePlan,
  type PracticeGoal,
  type PracticePlan,
} from './practicePlan';

function PlanBuilder({
  goal,
  onCancel,
  onStart,
  busy,
  error,
}: {
  goal: PracticeGoal;
  onCancel: () => void;
  onStart: (personaId: string, topic: string, hardest: string[]) => void;
  busy: boolean;
  error: string | null;
}) {
  const { personas, activePersonaId, selectPersona } = usePersonas();
  const defaultPersona = useMemo(
    () => personas.find((persona) => persona.mode === 'coach') ?? personas.find((persona) => persona.id === activePersonaId) ?? personas[0],
    [personas, activePersonaId],
  );
  const [personaId, setPersonaId] = useState(defaultPersona?.id ?? '');
  const [topic, setTopic] = useState('');
  const [hardest, setHardest] = useState<string[]>([]);

  useEffect(() => {
    if (personaId && personas.some((persona) => persona.id === personaId)) return;
    if (defaultPersona) setPersonaId(defaultPersona.id);
  }, [defaultPersona, personaId, personas]);

  return (
    <section className="practice-builder" aria-label={`Plan your ${goal.label} practice`}>
      <p className="eyebrow">Plan · {goal.label}</p>
      <h2>What should {personas.find((p) => p.id === personaId)?.name ?? 'your coach'} focus on?</h2>
      <label className="field">
        <span className="field-label">Role, topic or situation (optional)</span>
        <input
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
          maxLength={200}
          placeholder="e.g. Senior product trainer interview on Thursday"
        />
      </label>
      <fieldset className="practice-chips">
        <legend className="field-label">What feels hardest?</legend>
        {HARDEST_PARTS.map((part) => (
          <label key={part} className="practice-chip">
            <input
              type="checkbox"
              checked={hardest.includes(part)}
              onChange={(event) =>
                setHardest((previous) =>
                  event.target.checked ? [...previous, part] : previous.filter((item) => item !== part),
                )
              }
            />
            <span>{part}</span>
          </label>
        ))}
      </fieldset>
      <PersonaPicker
        personas={personas}
        activePersonaId={personaId || activePersonaId}
        onSelect={(id) => {
          setPersonaId(id);
          selectPersona(id);
        }}
        disabled={busy}
      />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="persona-action-row">
        <Button disabled={busy || !personaId} onClick={() => onStart(personaId, topic, hardest)}>
          {busy ? 'Starting…' : 'Start my first 5 minutes'}
        </Button>
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </section>
  );
}

export function PracticeHome() {
  const navigate = useNavigate();
  const { loadConversations } = useConversations();
  const [plan, setPlan] = useState<PracticePlan | null>(() => loadPracticePlan());
  const [sessions, setSessions] = useState<CoachSession[]>([]);
  const [builderGoal, setBuilderGoal] = useState<PracticeGoal | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listCoachSessions()
      .then((items) => {
        if (!cancelled) setSessions(items);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  async function begin(goal: PracticeGoal, personaId: string, topic: string, hardest: string[]) {
    setBusy(true);
    setError(null);
    try {
      const result = await startCoachSession(personaId, goal.scenarioId);
      const nextPlan: PracticePlan = {
        goalId: goal.id,
        scenarioId: goal.scenarioId,
        label: goal.label,
        personaId,
        topic,
        hardest,
        createdAt: new Date().toISOString(),
        sessions: 7,
        completedSessionIds: [],
      };
      savePracticePlan(nextPlan);
      setPlan(nextPlan);
      await loadConversations();
      navigate(`/practice/s/${result.conversation.id}`, {
        state: { plan: nextPlan, session: result.session },
      });
    } catch (startError) {
      setError(startError instanceof Error ? startError.message : 'Could not start practice.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="practice-home">
      <header className="practice-header">
        <div>
          <p className="eyebrow">Practice</p>
          <h1>What are you getting ready for?</h1>
          <p className="field-hint">
            Short rehearsals with a speaking coach, then feedback you can use. Private to this
            machine.
          </p>
        </div>
        <Link className="text-button" to="/chat">Open Talk instead</Link>
      </header>

      {plan && !builderGoal && (
        <section className="practice-plan-card" aria-label="Your practice plan">
          <div>
            <p className="eyebrow">Your plan · {plan.label}</p>
            <h2>Today · 5 minutes</h2>
            <p className="field-hint">
              {plan.completedSessionIds.length} of {plan.sessions} sessions done
              {plan.topic ? ` · ${plan.topic}` : ''}. Skipping a day changes nothing.
            </p>
          </div>
          <div className="persona-action-row">
            <Button
              onClick={() => void begin(goalForId(plan.goalId), plan.personaId, plan.topic, plan.hardest)}
              disabled={busy}
            >
              {busy ? 'Starting…' : 'Start today’s 5 minutes'}
            </Button>
            <Button variant="ghost" onClick={() => setBuilderGoal(goalForId(plan.goalId))} disabled={busy}>
              Change goal
            </Button>
          </div>
        </section>
      )}

      {builderGoal ? (
        <PlanBuilder
          goal={builderGoal}
          busy={busy}
          error={error}
          onCancel={() => {
            setBuilderGoal(null);
            setError(null);
          }}
          onStart={(personaId, topic, hardest) =>
            void begin(builderGoal, personaId, topic, hardest)
          }
        />
      ) : (
        <section aria-label="Practice goals">
          <div className="practice-goal-grid">
            {PRACTICE_GOALS.map((goal) => (
              <button
                key={goal.id}
                type="button"
                className="practice-goal-card"
                onClick={() => setBuilderGoal(goal)}
                disabled={busy}
              >
                <strong>{goal.label}</strong>
                <span>{goal.description}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {error && !builderGoal && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <section className="practice-recent" aria-label="Recent sessions">
        <h2>Recent sessions</h2>
        {sessions.length === 0 ? (
          <p className="field-hint">No practice sessions yet. Pick a goal to start.</p>
        ) : (
          <ul>
            {sessions.slice(0, 5).map((session) => (
              <li key={session.id} className="practice-recent-item">
                <div>
                  <strong>{session.scenario.title}</strong>
                  <span className="note-meta">
                    {formatTime(session.created_at)}
                    {session.scorecard
                      ? ` · Overall ${session.scorecard.overall}/5${
                          session.scorecard.strengths[0]
                            ? ` · “${session.scorecard.strengths[0]}”`
                            : ''
                        }`
                      : ' · In progress'}
                  </span>
                </div>
                <Link
                  className="text-button"
                  to={
                    session.scorecard
                      ? `/practice/s/${session.conversation_id}/review`
                      : `/practice/s/${session.conversation_id}`
                  }
                >
                  {session.scorecard ? 'Open feedback' : 'Continue'}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="field-hint">
        Practice is private. Nothing you say here is shared unless you choose to share it ·{' '}
        {personaRoleLabel({ mode: 'coach' })}
      </p>
    </div>
  );
}

export { PlanBuilder };
