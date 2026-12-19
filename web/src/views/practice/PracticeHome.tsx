import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { createCoachPlan, listCoachPlans, listCoachSessions, startCoachSession } from '../../api/coach';
import { formatTime } from '../../format';
import { JobCapabilityNotice } from '../../shell/JobCapabilityNotice';
import { PersonaPicker } from '../../shell/PersonaPicker';
import { personaHasJob, personaRoleLabel } from '../../shell/personaRole';
import { StagePresence } from '../../shell/StagePresence';
import { useConversations } from '../../state/ConversationsProvider';
import { usePersonas } from '../../state/PersonasProvider';
import type { CoachSession } from '../../types';
import { Icon, type IconName } from '../../ui/Icon';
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
  const selectedPersona = personas.find((persona) => persona.id === personaId) ?? null;

  useEffect(() => {
    if (personaId && personas.some((persona) => persona.id === personaId)) return;
    if (defaultPersona) setPersonaId(defaultPersona.id);
  }, [defaultPersona, personaId, personas]);

  return (
    <section className="practice-builder" aria-label={`Plan your ${goal.label} practice`}>
      <div className="builder-heading">
        <span className="builder-sigil" aria-hidden="true">
          <Icon name="sparkles" size={22} />
        </span>
        <div>
          <p className="eyebrow">Plan · {goal.label}</p>
          <h2>What should {personas.find((p) => p.id === personaId)?.name ?? 'your coach'} focus on?</h2>
        </div>
      </div>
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
      <JobCapabilityNotice persona={selectedPersona} job="practice" />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="persona-action-row">
        <Button
          disabled={busy || !personaId || !selectedPersona || !personaHasJob(selectedPersona, 'practice')}
          onClick={() => onStart(personaId, topic, hardest)}
        >
          {busy ? 'Starting?' : 'Start my first 5 minutes'}
        </Button>
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </section>
  );
}

const GOAL_META: Record<string, { icon: IconName; scene: string }> = {
  interview: { icon: 'masks', scene: 'Scene 01' },
  presentation: { icon: 'play', scene: 'Scene 02' },
  'hard-conversation': { icon: 'wave', scene: 'Scene 03' },
  language: { icon: 'sparkles', scene: 'Scene 04' },
  custom: { icon: 'book', scene: 'Scene 05' },
};

export function PracticeHome() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const onboarding = searchParams.get('onboarding');
  const { loadConversations } = useConversations();
  const { personas, activePersonaId } = usePersonas();
  const coachPersona =
    personas.find((persona) => persona.mode === 'coach') ??
    personas.find((persona) => persona.id === activePersonaId) ??
    personas[0] ??
    null;
  const [plan, setPlan] = useState<PracticePlan | null>(() => loadPracticePlan());
  const [sessions, setSessions] = useState<CoachSession[]>([]);
  useEffect(() => {
    let cancelled = false;
    listCoachPlans(coachPersona?.id)
      .then((plans) => {
        if (cancelled) return;
        const active = plans.find((item) => item.status === 'active') ?? plans[0];
        if (!active) return;
        const mapped: PracticePlan = {
          id: active.id,
          goalId: active.goal_id,
          scenarioId: active.scenario_id,
          label: active.label,
          personaId: active.persona_id,
          topic: active.topic,
          hardest: active.focus_areas,
          createdAt: active.created_at,
          sessions: active.total_sessions,
          completedSessionIds: active.completed_session_ids,
        };
        setPlan(mapped);
        savePracticePlan(mapped);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [coachPersona?.id]);
  const [builderGoal, setBuilderGoal] = useState<PracticeGoal | null>(() =>
    onboarding === 'practice' ? goalForId('interview') : null,
  );
  useEffect(() => {
    if (onboarding === 'practice') setBuilderGoal(goalForId('interview'));
  }, [onboarding]);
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
      let planId =
        plan?.id && plan.goalId === goal.id && plan.personaId === personaId ? plan.id : undefined;
      if (!planId) {
        try {
          const createdPlan = await createCoachPlan({
            persona_id: personaId,
            goal_id: goal.id,
            label: goal.label,
            scenario_id: goal.scenarioId,
            topic,
            focus_areas: hardest,
            total_sessions: 7,
          });
          planId = createdPlan.id;
        } catch {
          // The local plan shell stays available when the plan endpoint is unreachable.
        }
      }
      const result = await startCoachSession(personaId, goal.scenarioId, undefined, planId);
      const nextPlan: PracticePlan = {
        id: planId,
        goalId: goal.id,
        scenarioId: goal.scenarioId,
        label: goal.label,
        personaId,
        topic,
        hardest,
        createdAt: new Date().toISOString(),
        sessions: 7,
        completedSessionIds: plan && plan.id === planId ? plan.completedSessionIds : [],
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
    <div className="practice-home practice-rehearsal">
      <header className="practice-header practice-hero">
        <div className="practice-hero-copy">
          <p className="stage-kicker">
            <span className="stage-kicker-dot" aria-hidden="true" />
            Practice Studio
            <span className="stage-kicker-muted">the rehearsal room</span>
          </p>
          <h1>What are you getting ready for?</h1>
          <p className="practice-hero-sub">
            Short rehearsals with a speaking coach, then feedback you can use. Step in, try a
            scene, and build momentum.
          </p>
          <div className="practice-hero-actions">
            <Link className="home-hero-talk" to="/chat">
              Open Talk instead <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
        {coachPersona && (
          <div className="practice-hero-stage">
            <div className="practice-hero-glow" aria-hidden="true" />
            <StagePresence
              name={coachPersona.name}
              roleLabel={personaRoleLabel(coachPersona)}
              mode={coachPersona.mode}
              photoUrl={coachPersona.photo_url}
              size="panel"
              kicker="Your rehearsal coach"
            />
          </div>
        )}
      </header>

      {plan && !builderGoal && (
        <section className="practice-plan-card practice-ticket" aria-label="Your practice plan">
          <div className="practice-ticket-main">
            <p className="eyebrow">Your plan · {plan.label}</p>
            <h2>Today · 5 minutes</h2>
            <p className="field-hint">
              {plan.completedSessionIds.length} of {plan.sessions} sessions done
              {plan.topic ? ` · ${plan.topic}` : ''}. Skipping a day changes nothing.
            </p>
            <div className="practice-ticket-dots" aria-hidden="true">
              {Array.from({ length: plan.sessions }).map((_, index) => (
                <span
                  key={index}
                  className={index < plan.completedSessionIds.length ? 'is-done' : ''}
                />
              ))}
            </div>
          </div>
          <div className="practice-ticket-stub">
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
        <section aria-label="Practice goals" className="practice-scenes">
          <div className="practice-scenes-heading">
            <p className="eyebrow">Choose your scene</p>
            <h2>Pick the moment you want to own.</h2>
          </div>
          <div className="practice-goal-grid">
            {PRACTICE_GOALS.map((goal, index) => {
              const meta = GOAL_META[goal.id] ?? { icon: 'sparkles' as IconName, scene: 'Scene' };
              return (
                <button
                  key={goal.id}
                  type="button"
                  className={`practice-goal-card goal-${goal.id}`}
                  data-goal={goal.id}
                  style={{ '--goal-index': index } as CSSProperties}
                  onClick={() => setBuilderGoal(goal)}
                  disabled={busy}
                >
                  <span className="goal-aura" aria-hidden="true" />
                  <span className="goal-top" aria-hidden="true">
                    <span className="goal-sigil">
                      <Icon name={meta.icon} size={26} />
                    </span>
                    <span className="goal-scene">{meta.scene}</span>
                  </span>
                  <strong>{goal.label}</strong>
                  <span className="goal-desc">{goal.description}</span>
                  <span className="goal-enter" aria-hidden="true">
                    Take the stage <Icon name="arrowRight" size={14} />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {error && !builderGoal && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <section className="practice-recent" aria-label="Recent sessions">
        <div className="practice-recent-heading">
          <span className="recent-reel" aria-hidden="true"><Icon name="play" size={16} /></span>
          <h2>Recent sessions</h2>
        </div>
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
        Your sessions save to your Library. Nothing you say here is shared unless you choose to ·{' '}
        {personaRoleLabel({ mode: 'coach' })}
      </p>
    </div>
  );
}

export { PlanBuilder };
