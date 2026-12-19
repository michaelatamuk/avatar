import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Icon, type IconName } from '../../ui/Icon';
import { SetupChecklist } from '../../shell/SetupChecklist';
import { StagePresence } from '../../shell/StagePresence';
import { TruthPill } from '../../shell/TruthPill';
import { personaDisplayName, personaRoleLabel } from '../../shell/personaRole';
import { usePersonas } from '../../state/PersonasProvider';
import { useResumeItem } from './useResumeItem';

const JOB_CARDS: {
  to: string;
  job: string;
  eyebrow: string;
  title: string;
  description: string;
  action: string;
  icon: IconName;
  note: string;
}[] = [
  {
    to: '/practice',
    job: 'practice',
    eyebrow: 'Practice · Rehearsal room',
    title: 'Rehearse something that matters.',
    description: 'Five minutes with a speaking coach, then specific feedback you can use.',
    action: 'Start a practice',
    icon: 'masks',
    note: 'Spotlight on',
  },
  {
    to: '/present',
    job: 'present',
    eyebrow: 'Present · Broadcast booth',
    title: 'Make a talking-head clip.',
    description: 'Turn a script into a labelled video with captions and provenance.',
    action: 'Create a clip',
    icon: 'play',
    note: 'Roll camera',
  },
  {
    to: '/ask',
    job: 'ask',
    eyebrow: 'Ask · Reading room',
    title: 'Ask your own documents.',
    description: 'Grounded answers with sources, notes and approved reminders.',
    action: 'Ask a question',
    icon: 'book',
    note: 'Open the books',
  },
];

const ENABLED_STUDIOS: { id: string; title: string; description: string; to: string }[] = [];

export function HomeView() {
  const { activePersona } = usePersonas();
  const { loading, item, error } = useResumeItem();

  return (
    <div className="home-view home-stage">
      <header className="home-hero">
        <div className="home-hero-copy">
          <p className="stage-kicker">
            <span className="stage-kicker-dot" aria-hidden="true" />
            The Open Studio
            <span className="stage-kicker-muted">private to this machine</span>
          </p>
          <h1>
            What do you want to <em>make happen?</em>
          </h1>
          <p className="home-subtitle">
            One persona, your voice, your memory and your rules. Step into a room and start
            creating — you can switch personas anytime.
          </p>
          <div className="home-hero-actions">
            <Link className="home-hero-primary" to="/practice">
              Step into the studio
              <Icon name="arrowRight" size={18} />
            </Link>
            <Link className="home-hero-talk" to="/chat">
              Or just talk to Nova <span aria-hidden="true">→</span>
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
            <h2>Start with an outcome below — no microphone needed.</h2>
            <p>
              Pick Practice, Present or Ask. Or just talk to Nova if you would rather explore first.
            </p>
          </div>
        </section>
      )}

      <section className="home-jobs" aria-label="What do you want to make happen?">
        {JOB_CARDS.map((card, index) => (
          <article
            key={card.to}
            className={`home-job-card home-job-${card.job}`}
            style={{ '--job-index': index } as CSSProperties}
          >
            <div className="home-job-aura" aria-hidden="true" />
            <div className="home-job-top">
              <span className="home-job-icon" aria-hidden="true">
                <Icon name={card.icon} size={26} />
              </span>
              <span className="home-job-note">{card.note}</span>
            </div>
            <p className="eyebrow">{card.eyebrow}</p>
            <h2>{card.title}</h2>
            <p>{card.description}</p>
            <Link className="home-job-enter" to={card.to}>
              {card.action}
              <Icon name="arrowRight" size={16} />
            </Link>
          </article>
        ))}
      </section>

      {ENABLED_STUDIOS.length > 0 && (
        <section className="home-studios" aria-label="Studios">
          <p className="eyebrow">Studios</p>
          <div className="home-studio-grid">
            {ENABLED_STUDIOS.map((studio) => (
              <Link key={studio.id} to={studio.to} className="home-studio-card">
                <strong>{studio.title}</strong>
                <span>{studio.description}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <footer className="home-footer">
        <span>
          {activePersona
            ? `Your cast is ready — ${personaDisplayName(activePersona)} is active.`
            : 'Choose a goal to meet your first persona.'}
        </span>
        <span className="home-footer-note">Nothing leaves this machine unless you send it.</span>
      </footer>
    </div>
  );
}
