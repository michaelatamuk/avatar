import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n';

const BUILT_STUDIOS = [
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
    id: 'storybook',
    to: '/studios/storybook',
    eyebrow: 'Storybook Studio',
    title: 'Bedtime stories in a parent voice',
    description:
      'Record a consented parent voice sample, pick a theme and a value, and listen with word highlighting. The child avatar is always an illustration, never a clone.',
    actionKey: 'studios.openStorybook',
  },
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
  return (
    <div className="studios-shelf">
      <header className="studios-shelf-head">
        <p className="eyebrow">{t('studios.eyebrow')}</p>
        <h1>{t('studios.title')}</h1>
        <p className="studios-shelf-sub">{t('studios.subtitle')}</p>
      </header>
      <div className="studios-card-grid">
        {BUILT_STUDIOS.map((studio) => (
          <article key={studio.id} className="studios-card" data-studio={studio.id}>
            <span className="eyebrow">{studio.eyebrow}</span>
            <h2>{studio.title}</h2>
            <p>{studio.description}</p>
            <Link className="ui-button ui-button-primary" to={studio.to}>
              {t(studio.actionKey)}
            </Link>
          </article>
        ))}
      </div>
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
