import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Icon, type IconName } from '../../ui/Icon';
import { SetupChecklist } from '../../shell/SetupChecklist';
import { StagePresence } from '../../shell/StagePresence';
import { TruthPill } from '../../shell/TruthPill';
import { personaDisplayName, personaRoleLabel } from '../../shell/personaRole';
import { usePersonas } from '../../state/PersonasProvider';
import { useEffect, useState } from 'react';
import { listCoachPlans } from '../../api/coach';
import { api } from '../../api';
import type { CoachPlan } from '../../types';
import { useResumeItem } from './useResumeItem';
import { NextStepsShelf } from './NextStepsShelf';

const PLAY_CARDS: {
  to: string;
  play: string;
  eyebrow: string;
  title: string;
  description: string;
  action: string;
  icon: IconName;
  note: string;
}[] = [
  {
    to: '/talk',
    play: 'talk',
    eyebrow: 'Talk & Play · The lounge',
    title: 'Hang out with your persona.',
    description: 'Chat by text or voice, start a live call and watch lip-synced reply videos on stage.',
    action: 'Play with your persona',
    icon: 'sparkles',
    note: 'Lights up',
  },
  {
    to: '/imagine',
    play: 'imagine',
    eyebrow: 'Imagine · New picture',
    title: 'Picture your persona anywhere.',
    description:
      'Describe a scene, pick a style and generate a picture locally — with your persona photo as the reference.',
    action: 'Open Imagine',
    icon: 'palette',
    note: 'Fresh canvas',
  },
  {
    to: '/animate',
    play: 'animate',
    eyebrow: 'Animate · Living portrait',
    title: 'Make a photo move.',
    description:
      'Pick a motion and get a short silent clip — a breathing portrait loop, a nod, a smile or a slow push-in.',
    action: 'Open Animate',
    icon: 'film',
    note: 'Roll motion',
  },
  {
    to: '/look',
    play: 'look',
    eyebrow: 'Look · New eyes',
    title: 'Show your persona a picture.',
    description:
      'Upload a photo, ask a question and get an answer about what is in the image — spoken or turned into a video reply.',
    action: 'Open Look',
    icon: 'eye',
    note: 'Lights on',
  },
  {
    to: '/sing',
    play: 'sing',
    eyebrow: 'Sing · New song',
    title: 'Give your persona a song.',
    description:
      'Write a few lines, pick a style and let a local music model sing it — then turn it into a lip-synced clip.',
    action: 'Open Sing',
    icon: 'music',
    note: 'On stage',
  },
  {
    to: '/present/quick',
    play: 'quick',
    eyebrow: 'Photo Clip · One photo',
    title: 'Turn a photo into a talking clip.',
    description:
      'Upload one photo, type one line and pick a voice — a lip-synced clip is ready in about a minute.',
    action: 'Open Photo Clip',
    icon: 'image',
    note: 'One line',
  },
  {
    to: '/personas/new',
    play: 'cast',
    eyebrow: 'Casting Room · New character',
    title: 'Cast a new character.',
    description:
      'Storybook narrator, family interviewer, venue docent or companion — start from a fun template and make it yours.',
    action: 'Open the Casting Room',
    icon: 'studios',
    note: 'Curtain up',
  },
  {
    to: '/present/new',
    play: 'clip',
    eyebrow: 'Present · Quick clip',
    title: 'Put your persona on camera.',
    description: 'Type a line, pick a voice and turn your character into a captioned talking-head clip.',
    action: 'Make a talking clip',
    icon: 'play',
    note: 'Roll camera',
  },
];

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
    title: 'Rehearse the big moment.',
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
    note: 'On air',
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

      <section className="home-play" aria-labelledby="home-play-title">
        <div className="home-section-head">
          <p className="eyebrow">Start with fun</p>
          <h2 id="home-play-title">Play with your persona</h2>
        </div>
        <div className="home-play-grid">
          {PLAY_CARDS.map((card, index) => (
            <article
              key={card.to}
              className={`home-play-card home-play-${card.play}`}
              style={{ '--play-index': index } as CSSProperties}
            >
              <div className="home-play-aura" aria-hidden="true" />
              <div className="home-job-top">
                <span className="home-job-icon" aria-hidden="true">
                  <Icon name={card.icon} size={26} />
                </span>
                <span className="home-job-note">{card.note}</span>
              </div>
              <p className="eyebrow">{card.eyebrow}</p>
              <h3>{card.title}</h3>
              <p>{card.description}</p>
              <Link className="home-job-enter" to={card.to}>
                {card.play === 'talk' && activeName ? `Play with ${activeName}` : card.action}
                <Icon name="arrowRight" size={16} />
              </Link>
            </article>
          ))}
        </div>
      </section>

      <section className="home-work" aria-labelledby="home-work-title">
        <div className="home-section-head">
          <p className="eyebrow">Then put your persona to work</p>
          <h2 id="home-work-title">When you want to get things done</h2>
        </div>
        <div className="home-jobs" aria-label="Put your persona to work">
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
              <h3>{card.title}</h3>
              <p>{card.description}</p>
              <Link className="home-job-enter" to={card.to}>
                {card.action}
                <Icon name="arrowRight" size={16} />
              </Link>
            </article>
          ))}
        </div>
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
        <span className="home-footer-note">Every play, clip and note saves to your Library.</span>
      </footer>
    </div>
  );
}
