import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { categoryById, findApp, type AppCatalogEntry } from '../../apps/catalog';
import { usePinnedApps } from '../../state/appPrefs';
import { Icon } from '../../ui/Icon';
import { SetupChecklist } from '../../shell/SetupChecklist';
import { StagePresence } from '../../shell/StagePresence';
import { TruthPill } from '../../shell/TruthPill';
import { personaDisplayName, personaRoleLabel } from '../../shell/personaRole';
import { usePersonas } from '../../state/PersonasProvider';
import { listCoachPlans } from '../../api/coach';
import { api } from '../../api';
import type { CoachPlan } from '../../types';
import { useResumeItem } from './useResumeItem';
import { NextStepsShelf } from './NextStepsShelf';

function HomePlanCard() {
  const [plan, setPlan] = useState<CoachPlan | null>(null);
  useEffect(() => {
    let cancelled = false;
    listCoachPlans()
      .then((plans) => {
        if (cancelled) return;
        setPlan(plans.find((item) => item.status === 'active') ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  if (!plan) return null;
  return (
    <section className="home-resume home-plan-card" aria-label="Today's practice plan">
      <span className="home-easel-mark" aria-hidden="true">
        <Icon name="masks" size={22} />
      </span>
      <div className="home-easel-copy">
        <p className="eyebrow">Your practice plan · Today · 5 min</p>
        <h2>{plan.label}</h2>
        <p>
          {plan.completed_count} of {plan.total_sessions} sessions done. Skipping a day changes
          nothing.
        </p>
      </div>
      <Link className="home-easel-action" to="/practice">
        Open plan
        <Icon name="arrowRight" size={16} />
      </Link>
    </section>
  );
}

export function HomeView() {
  const { activePersona } = usePersonas();
  const { loading, item, error } = useResumeItem();
  const [hasClip, setHasClip] = useState(false);
  const pinnedIds = usePinnedApps();
  const pinnedApps = pinnedIds
    .map((appId) => findApp(appId))
    .filter((app): app is AppCatalogEntry => Boolean(app));
  const activeName = activePersona?.name ?? null;

  useEffect(() => {
    let cancelled = false;
    api
      .presenterJobs()
      .then((jobs) => {
        if (!cancelled) setHasClip(jobs.length > 0);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="home-view home-stage">
      <header className="home-hero">
        <div className="home-hero-copy">
          <p className="stage-kicker">
            <span className="stage-kicker-dot" aria-hidden="true" />
            The Open Studio
            <span className="stage-kicker-muted">a stage for one persona</span>
          </p>
          <h1>
            Say hi to <em>your persona.</em>
          </h1>
          <p className="home-subtitle">
            Give your character a face, a voice, a memory and a personality — then chat, call, play
            and make videos together. When you want to get things done, your persona is ready for
            that too.
          </p>
          <div className="home-hero-actions">
            <Link className="home-hero-primary" to="/talk">
              {activeName ? `Play with ${activeName}` : 'Start playing'}
              <Icon name="arrowRight" size={18} />
            </Link>
            <Link className="home-hero-talk" to="/present">
              Make a video clip
            </Link>
            <Link className="text-button home-hero-cast" to="/personas/new">
              Cast a new character <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
        <div className="home-hero-stage">
          <div className="home-hero-glow" aria-hidden="true" />
          {activePersona ? (
            <StagePresence
              name={activePersona.name}
              roleLabel={personaRoleLabel(activePersona)}
              mode={activePersona.mode}
              photoUrl={activePersona.photo_url}
              size="hero"
              kicker="Your active persona"
            />
          ) : (
            <div className="home-hero-standin">
              <span className="home-hero-standin-orb" aria-hidden="true" />
              <p className="eyebrow">Your cast is waiting in the wings</p>
              <p className="field-hint">Choose a persona to light up the stage.</p>
            </div>
          )}
          <div className="home-hero-truth">
            <TruthPill />
          </div>
        </div>
      </header>

      <SetupChecklist />

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p className="field-hint home-loading">Opening the studio…</p>
      ) : item ? (
        <section className="home-resume home-easel" aria-label="Pick up where you left off">
          <span className="home-easel-mark" aria-hidden="true">
            <Icon name="sparkles" size={22} />
          </span>
          <div className="home-easel-copy">
            <p className="eyebrow">Pick up where you left off</p>
            <h2>{item.title}</h2>
            <p>{item.detail}</p>
          </div>
          <Link className="home-easel-action" to={item.to}>
            {item.actionLabel}
            <Icon name="arrowRight" size={16} />
          </Link>
        </section>
      ) : (
        <section className="home-resume home-welcome" aria-label="Welcome">
          <span className="home-easel-mark" aria-hidden="true">
            <Icon name="sparkles" size={22} />
          </span>
          <div className="home-easel-copy">
            <p className="eyebrow">Welcome to your studio</p>
            <h2>{activeName ? `${activeName} is ready to play.` : 'Your stage is ready.'}</h2>
            <p>
              Say hi, cast another character, or scroll down when you want to put your persona to
              work.
            </p>
          </div>
        </section>
      )}

      <HomePlanCard />

      <NextStepsShelf hasClip={hasClip} />

      <section className="home-apps-section" aria-labelledby="home-apps-title">
        <div className="home-section-head home-section-head-row">
          <div>
            <p className="eyebrow">Start with fun</p>
            <h2 id="home-apps-title">Your apps</h2>
          </div>
          <Link className="home-all-apps" to="/apps">
            All apps
            <Icon name="arrowRight" size={15} />
          </Link>
        </div>
        {pinnedApps.length > 0 ? (
          <div className="home-apps-grid">
            {pinnedApps.map((app) => (
              <article key={app.id} className="home-app-card" data-app={app.id}>
                <div className="home-app-card-top">
                  <span className="home-app-icon" aria-hidden="true">
                    <Icon name={app.icon} size={22} />
                  </span>
                  <span className="home-app-cat">{categoryById(app.category).title}</span>
                </div>
                <h3>{app.title}</h3>
                <p>{app.description}</p>
                <Link to={app.to}>
                  {app.id === 'talk' && activeName
                    ? `Play with ${activeName}`
                    : (app.cta ?? `Open ${app.title}`)}
                  <Icon name="arrowRight" size={15} />
                </Link>
              </article>
            ))}
          </div>
        ) : (
          <p className="field-hint">
            No quick apps pinned yet. <Link to="/apps">Choose apps</Link> to pin up to four.
          </p>
        )}
      </section>

      <section className="home-apps-section" aria-labelledby="home-work-title">
        <div className="home-section-head">
          <p className="eyebrow">Then put your persona to work</p>
          <h2 id="home-work-title">More in the studio</h2>
        </div>
        <div className="home-quick-links">
          <Link to="/present">Create a clip</Link>
          <Link to="/practice">Start a practice</Link>
          <Link to="/ask">Ask a question</Link>
          <Link to="/apps">All apps</Link>
          <Link to="/studios">All studios</Link>
          <Link to="/tools">Other tools</Link>
        </div>
      </section>

      <section className="home-studios-band" aria-label="Studios">
        <p>
          Longer projects live on the Studios shelf — rehearsals, stories and books, dubbing,
          lessons and more.
        </p>
        <Link className="home-all-apps" to="/studios">
          Open Studios
          <Icon name="arrowRight" size={15} />
        </Link>
      </section>

      <footer className="home-footer">
        <span>
          {activePersona
            ? `Your cast is ready — ${personaDisplayName(activePersona)} is active.`
            : 'Choose a goal to meet your first persona.'}
        </span>
        <span className="home-footer-note">Every play, clip and note saves to your Library.</span>
      </footer>
    </div>
  );
}
