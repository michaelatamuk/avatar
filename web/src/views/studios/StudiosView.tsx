import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useI18n } from '../../i18n';

const AVATAR_STUDIOS = [
  {
    id: 'practice',
    to: '/practice',
    eyebrow: 'Practice',
    title: 'Rehearse real conversations',
    description:
      'Practise an interview, presentation or hard conversation with a coach and get scored feedback and a practice plan.',
    actionKey: 'studios.openPractice',
  },
  {
    id: 'storybook',
    to: '/studios/storybook',
    eyebrow: 'Storybook Studio',
    title: 'Bedtime stories in a parent voice',
    description:
      'Record about one minute of a parent voice, pick a theme and a value, and listen with word highlighting. The child avatar is always an illustration, never a clone.',
    actionKey: 'studios.openStorybook',
  },
  {
    id: 'memoir',
    to: '/studios/memoir',
    eyebrow: 'Memoir Studio',
    title: 'Keep the stories in your own voice',
    description:
      'A weekly prompt, real recordings with photos, a printable book and an audiobook pack. Family links open one chapter read-only.',
    actionKey: 'studios.openMemoir',
  },
  {
    id: 'dub',
    to: '/studios/dub',
    eyebrow: 'Dub Studio',
    title: 'Dub a video into another language',
    description:
      'Paste the script, translate it, hear it in a persona voice and render a talking-head version in the target language.',
    actionKey: 'studios.openDub',
  },
  {
    id: 'lesson',
    to: '/studios/lesson',
    eyebrow: 'Lesson Studio',
    title: 'Turn a topic or notes into a short lesson',
    description:
      'Get a plain-language summary, key points and a quick quiz, listen in a persona voice or render a talking-head lesson.',
    actionKey: 'studios.openLesson',
  },
  {
    id: 'podcast',
    to: '/studios/podcast',
    eyebrow: 'Podcast / Interview Studio',
    title: 'Record an interview with a persona host',
    description:
      'The host asks the questions, you answer in your own words, and at the end you get a summary, show notes and clip ideas.',
    actionKey: 'studios.openPodcast',
  },
];

const OTHER_TOOLS = [
  {
    id: 'docent',
    to: '/studios/docent',
    eyebrow: 'Curator Docent',
    title: 'A venue guide that only answers from approved notes',
    description:
      'Approve every answer, print a QR poster and table tent, and run the visitor kiosk with visible sources and a permanent AI-docent label.',
    actionKey: 'studios.openDocent',
  },
  {
    id: 'care',
    to: '/studios/care',
    eyebrow: 'Care sessions',
    title: 'Staff-facilitated reminiscence sessions',
    description:
      'Pick a theme, bring photos or a song, skip the camera and keep usage stats only unless staff opt in to notes.',
    actionKey: 'studios.openCare',
  },
];

export function StudiosView() {
  const { t } = useI18n();
  const location = useLocation();

  useEffect(() => {
    if (location.hash !== '#other-tools') return undefined;
    const timer = window.setTimeout(() => {
      document.getElementById('other-tools')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [location.hash]);

  return (
    <div className="studios-shelf">
      <header className="studios-shelf-head">
        <p className="eyebrow">{t('studios.eyebrow')}</p>
        <h1>{t('studios.title')}</h1>
        <p className="studios-shelf-sub">{t('studios.subtitle')}</p>
      </header>

      <section className="studios-section" aria-label={t('studios.avatarStudios')}>
        <div className="studios-section-head">
          <h2>{t('studios.avatarStudios')}</h2>
          <p>{t('studios.avatarStudiosSub')}</p>
        </div>
        <div className="studios-card-grid">
          {AVATAR_STUDIOS.map((studio) => (
            <article key={studio.id} className="studios-card" data-studio={studio.id}>
              <span className="eyebrow">{studio.eyebrow}</span>
              <h3>{studio.title}</h3>
              <p>{studio.description}</p>
              <Link className="ui-button ui-button-primary" to={studio.to}>
                {t(studio.actionKey)}
              </Link>
            </article>
          ))}
        </div>
      </section>

      <section id="other-tools" className="studios-section" aria-label={t('studios.otherTools')}>
        <div className="studios-section-head">
          <h2>{t('studios.otherTools')}</h2>
          <p>{t('studios.otherToolsSub')}</p>
        </div>
        <div className="studios-card-grid">
          {OTHER_TOOLS.map((studio) => (
            <article key={studio.id} className="studios-card" data-studio={studio.id}>
              <span className="eyebrow">{studio.eyebrow}</span>
              <h3>{studio.title}</h3>
              <p>{studio.description}</p>
              <Link className="ui-button ui-button-primary" to={studio.to}>
                {t(studio.actionKey)}
              </Link>
            </article>
          ))}
        </div>
        <p className="field-hint">{t('studios.otherToolsHint')}</p>
      </section>

      <aside className="studios-labs-strip" aria-label="More tools in Labs">
        <div>
          <strong>{t('studios.labsTitle')}</strong>
          <p>{t('studios.labsBody')}</p>
        </div>
        <div className="persona-action-row">
          <Link className="text-button" to="/labs">
            {t('studios.openLabs')}
          </Link>
          <Link className="text-button" to="/talk">
            {t('studios.backToTalk')}
          </Link>
        </div>
      </aside>
    </div>
  );
}
