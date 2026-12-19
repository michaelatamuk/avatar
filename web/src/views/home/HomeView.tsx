import { Link } from 'react-router-dom';
import { Icon, type IconName } from '../../ui/Icon';
import { SetupChecklist } from '../../shell/SetupChecklist';
import { TruthPill } from '../../shell/TruthPill';
import { personaDisplayName } from '../../shell/personaRole';
import { usePersonas } from '../../state/PersonasProvider';
import { useResumeItem } from './useResumeItem';

const JOB_CARDS: {
  to: string;
  eyebrow: string;
  title: string;
  description: string;
  action: string;
  icon: IconName;
}[] = [
  {
    to: '/practice',
    eyebrow: 'Practice',
    title: 'Rehearse something that matters.',
    description: 'Five minutes with a speaking coach, then specific feedback you can use.',
    action: 'Start a practice',
    icon: 'mic',
  },
  {
    to: '/present',
    eyebrow: 'Present',
    title: 'Make a talking-head clip.',
    description: 'Turn a script into a labelled video with captions and provenance.',
    action: 'Create a clip',
    icon: 'play',
  },
  {
    to: '/ask',
    eyebrow: 'Ask',
    title: 'Ask your own documents.',
    description: 'Grounded answers with sources, notes and approved reminders.',
    action: 'Ask a question',
    icon: 'search',
  },
];

const ENABLED_STUDIOS: { id: string; title: string; description: string; to: string }[] = [];

export function HomeView() {
  const { activePersona } = usePersonas();
  const { loading, item, error } = useResumeItem();

  return (
    <div className="home-view">
      <header className="home-header">
        <div>
          <p className="eyebrow">Home</p>
          <h1>What do you want to make happen?</h1>
          <p className="home-subtitle">
            One persona, your voice, your memory and your rules. Start with an outcome — you can
            switch personas anytime.
          </p>
        </div>
        <TruthPill />
      </header>

      <SetupChecklist />

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p className="field-hint">Loading your studio…</p>
      ) : item ? (
        <section className="home-resume" aria-label="Pick up where you left off">
          <p className="eyebrow">Pick up where you left off</p>
          <h2>{item.title}</h2>
          <p>{item.detail}</p>
          <Link className="ui-button ui-button-primary" to={item.to}>
            {item.actionLabel}
          </Link>
        </section>
      ) : (
        <section className="home-resume home-welcome" aria-label="Welcome">
          <p className="eyebrow">Welcome to your studio</p>
          <h2>Start with an outcome below — no microphone needed.</h2>
          <p>
            Pick Practice, Present or Ask. Or just talk to Nova if you would rather explore first.
          </p>
        </section>
      )}

      <section className="home-jobs" aria-label="What do you want to make happen?">
        {JOB_CARDS.map((card) => (
          <article key={card.to} className="home-job-card">
            <span className="home-job-icon" aria-hidden="true">
              <Icon name={card.icon} size={22} />
            </span>
            <p className="eyebrow">{card.eyebrow}</p>
            <h2>{card.title}</h2>
            <p>{card.description}</p>
            <Link className="ui-button ui-button-secondary" to={card.to}>
              {card.action}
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
        <Link className="text-button" to="/chat">
          Or just talk to Nova →
        </Link>
      </footer>
    </div>
  );
}
