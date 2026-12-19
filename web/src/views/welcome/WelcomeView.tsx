import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n';

const ONBOARDING_KEY = 'avatar.onboarding.v1.done';
const LEGACY_WELCOME_KEYS = ['avatar.welcome.v1.done', 'avatar.tour.v1', 'avatar.firstRun.v1'];

const CHOICES: {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  action: string;
  to: string;
}[] = [
  {
    id: 'clip',
    eyebrow: 'Photo clip',
    title: 'Make a talking clip from your photo',
    description: 'Upload one photo, type one line and get a lip-sync clip in about a minute.',
    action: 'Pick a photo',
    to: '/present/quick',
  },
  {
    id: 'practice',
    eyebrow: 'Practice',
    title: 'Rehearse a conversation',
    description: 'Plan a short practice, step into the rehearsal room and get specific feedback.',
    action: 'Start a practice',
    to: '/practice?onboarding=practice',
  },
  {
    id: 'present',
    eyebrow: 'Present',
    title: 'Make a talking-head clip',
    description: 'Pick a template scene, write a script and render a captioned clip.',
    action: 'Open a template',
    to: '/present/new?template=course-intro&onboarding=present',
  },
  {
    id: 'ask',
    eyebrow: 'Ask',
    title: 'Ask your own documents',
    description: 'Add files or try a sample document, then get grounded answers with sources.',
    action: 'Open Ask',
    to: '/ask?onboarding=ask',
  },
  {
    id: 'memoir',
    eyebrow: 'Memoir',
    title: 'Keep a family story',
    description: 'Start with one gentle prompt and consent-first recording or typing.',
    action: 'Start your first memory',
    to: '/welcome/memoir',
  },
  {
    id: 'explore',
    eyebrow: 'Explore',
    title: 'Just talk to your persona',
    description: 'Say hi in Talk & Play — no microphone or camera needed.',
    action: 'Start talking',
    to: '/talk?onboarding=explore',
  },
];

export function WelcomeView() {
  const { t } = useI18n();
  useEffect(() => {
    try {
      LEGACY_WELCOME_KEYS.forEach((key) => window.localStorage.removeItem(key));
    } catch {
      // storage unavailable; onboarding still works for this visit
    }
  }, []);

  function rememberChoice() {
    try {
      window.localStorage.setItem(ONBOARDING_KEY, '1');
    } catch {
      // storage unavailable; the chosen page still opens
    }
  }

  return (
    <div className="welcome-screen">
      <header className="welcome-screen-brand">
        <span className="brand-mark" aria-hidden="true">
          <span />
        </span>
        <div>
          <div className="brand-name">AVATAR</div>
          <div className="brand-tag">The Living Studio</div>
        </div>
      </header>
      <main className="welcome-screen-main">
        <p className="eyebrow">Welcome</p>
        <h1>{t('welcome.title')}</h1>
        <p className="welcome-screen-sub">{t('welcome.sub')}</p>
        <div className="welcome-choice-grid">
          {CHOICES.map((choice) => (
            <Link
              key={choice.id}
              className="welcome-choice-card"
              to={choice.to}
              onClick={rememberChoice}
            >
              <span className="welcome-card-eyebrow">{choice.eyebrow}</span>
              <strong>{choice.id === 'explore' ? t('welcome.explore') : choice.title}</strong>
              <span>{choice.id === 'explore' ? t('welcome.exploreDesc') : choice.description}</span>
              <em>
                {choice.id === 'explore' ? t('welcome.exploreAction') : choice.action} →
              </em>
            </Link>
          ))}
        </div>
        <p className="welcome-trust-line">
          Everything you make stays in your studio. You approve every action. AI-generated outputs
          are always labelled.
        </p>
        <details className="welcome-data">
          <summary>How your data works</summary>
          <p>
            Personas, chats, memories, files and clips live in your studio folder. Nothing is shared
            unless you choose to share it, the microphone is optional, and you can review or forget
            stored data at any time.
          </p>
          <Link className="text-button" to="/settings/data-privacy">
            Open Data &amp; privacy
          </Link>
        </details>
      </main>
    </div>
  );
}
