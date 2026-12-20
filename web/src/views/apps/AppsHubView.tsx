import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  APP_CATALOG,
  APP_CATEGORIES,
  MAX_PINNED_APPS,
  findApp,
  type AppCatalogEntry,
  type AppCategoryId,
} from '../../apps/catalog';
import { togglePinnedApp, usePinnedApps, useRecentApps } from '../../state/appPrefs';
import { Icon } from '../../ui/Icon';
import { AppArtwork } from './AppArtwork';

const APP_TAGLINES: Record<string, string> = {
  'photo-clip': 'One photo, one line, one talking clip.',
  talk: 'Chat, call and watch replies.',
  present: 'Script to captioned presenter video.',
  imagine: 'Describe a picture. Watch it appear.',
  animate: 'Bring a still photo to life.',
  look: 'Show a picture. Ask anything.',
  sing: 'Write lyrics. Hear a song.',
  sound: 'Describe a sound. Get a clip.',
  personas: 'One character, everywhere you create.',
};
const FEATURED_APP_ID = 'imagine';

function normalizeCategory(value: string | null): AppCategoryId | 'all' {
  if (!value) return 'all';
  return APP_CATEGORIES.some((category) => category.id === value)
    ? (value as AppCategoryId)
    : 'all';
}

function matchesQuery(app: AppCatalogEntry, query: string): boolean {
  if (!query) return true;
  const haystack = [
    app.title,
    app.description,
    app.keywords,
    APP_CATEGORIES.find((category) => category.id === app.category)?.title ?? '',
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(query);
}

function AppCard({
  app,
  pinned,
  pinDisabled,
  onPin,
  compact = false,
}: {
  app: AppCatalogEntry;
  pinned: boolean;
  pinDisabled: boolean;
  onPin: (app: AppCatalogEntry) => void;
  compact?: boolean;
}) {
  const categoryTitle =
    APP_CATEGORIES.find((category) => category.id === app.category)?.title ?? '';
  const featured = app.id === FEATURED_APP_ID;
  const tagline = APP_TAGLINES[app.id] ?? app.description;
  return (
    <article
      className={`apps-card ${featured ? 'is-featured' : ''} ${compact ? 'is-compact' : ''}`.trim()}
      data-app={app.id}
      data-category={app.category}
    >
      <Link className="apps-card-main" to={app.to} title={app.description}>
        <span className="apps-card-art" aria-hidden="true">
          <AppArtwork appId={app.id} featured={featured} />
        </span>
        <span className="apps-card-scrim" aria-hidden="true" />
        <span className="apps-card-content">
          <span className="apps-card-mark" aria-hidden="true">
            <Icon name={app.icon} size={featured ? 22 : 17} />
          </span>
          <span className="apps-card-copy">
            <span className="apps-card-cat">{categoryTitle}</span>
            <strong>{app.title}</strong>
            {!compact && <span className="apps-card-tagline">{tagline}</span>}
          </span>
          <span className="apps-card-cta">
            Open <Icon name="arrowRight" size={15} />
          </span>
        </span>
      </Link>
      {!compact && (
        <button
          type="button"
          className="apps-pin"
          aria-pressed={pinned}
          aria-label={`${pinned ? 'Unpin' : 'Pin'} ${app.title}`}
          disabled={pinDisabled}
          title={
            pinDisabled
              ? `Quick apps are full (${MAX_PINNED_APPS}). Unpin one first.`
              : pinned
                ? 'Remove from Quick apps'
                : 'Pin to Quick apps'
          }
          onClick={() => onPin(app)}
        >
          <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
            <path
              d="M7 4h10v16l-5-4-5 4z"
              fill={pinned ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      )}
    </article>
  );
}

export function AppsHubView() {
  const [searchParams, setSearchParams] = useSearchParams();
  const category = normalizeCategory(searchParams.get('category'));
  const query = (searchParams.get('q') ?? '').trim();
  const pinnedIds = usePinnedApps();
  const recentIds = useRecentApps();
  const [notice, setNotice] = useState<string | null>(null);

  const normalizedQuery = query.toLowerCase();
  const visibleApps = useMemo(
    () =>
      APP_CATALOG.filter(
        (app) =>
          (category === 'all' || app.category === category) && matchesQuery(app, normalizedQuery),
      ),
    [category, normalizedQuery],
  );
  const recentApps = useMemo(
    () => recentIds.map((id) => findApp(id)).filter((app): app is AppCatalogEntry => Boolean(app)),
    [recentIds],
  );
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: APP_CATALOG.length };
    for (const item of APP_CATALOG) {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
    return counts;
  }, []);

  function updateParams(nextCategory: AppCategoryId | 'all', nextQuery: string) {
    const params: Record<string, string> = {};
    if (nextCategory !== 'all') params.category = nextCategory;
    if (nextQuery.trim()) params.q = nextQuery.trim();
    setSearchParams(params, { replace: true });
  }

  function handlePin(app: AppCatalogEntry) {
    const result = togglePinnedApp(app.id);
    if (result.changed) setNotice(null);
    else setNotice(`Quick apps are full (${MAX_PINNED_APPS}). Unpin one first.`);
  }

  const showOverview = category === 'all' && !normalizedQuery;
  const hasResults = visibleApps.length > 0;

  return (
    <div className="apps-hub">
      <header className="apps-hub-head">
        <div className="apps-hub-head-copy">
          <p className="eyebrow apps-eyebrow">
            <span className="apps-eyebrow-dot" aria-hidden="true" />
            Avatar Apps
          </p>
          <h1>Pick what you want to do.</h1>
          <p className="apps-hub-sub">
            Every everyday ability in one place. Pin up to {MAX_PINNED_APPS} to the sidebar; new
            modes and apps appear here as they ship.
          </p>
        </div>
      </header>

      <div className="apps-controls">
        <label className="apps-search">
          <span className="ui-sr-only">Search apps</span>
          <Icon name="search" size={18} />
          <input
            type="search"
            value={query}
            placeholder="Search apps and modes"
            aria-label="Search apps"
            onChange={(event) => updateParams(category, event.target.value)}
          />
        </label>
        <div className="apps-chips" role="group" aria-label="App categories">
          <button
            type="button"
            className={`apps-chip ${category === 'all' ? 'is-active' : ''}`.trim()}
            aria-pressed={category === 'all'}
            onClick={() => updateParams('all', query)}
          >
            All apps <span className="apps-chip-count">{categoryCounts.all}</span>
          </button>
          {APP_CATEGORIES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`apps-chip ${category === item.id ? 'is-active' : ''}`.trim()}
              aria-pressed={category === item.id}
              title={item.description}
              onClick={() => updateParams(item.id, query)}
            >
              {item.title} <span className="apps-chip-count">{categoryCounts[item.id] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <p className="field-hint apps-notice" role="status">
          {notice}
        </p>
      )}

      {showOverview && recentApps.length > 0 && (
        <section className="apps-recent" aria-label="Recently used">
          <p className="apps-section-kicker">Recently used</p>
          <div className="apps-recent-row">
            {recentApps.map((app) => (
              <Link key={app.id} className="apps-recent-link" to={app.to}>
                <Icon name={app.icon} size={15} />
                {app.title}
              </Link>
            ))}
          </div>
        </section>
      )}

      {hasResults ? (
        <div className="apps-index">
          <div className="apps-grid" aria-label="Apps">
            {visibleApps.map((app) => {
              const pinned = pinnedIds.includes(app.id);
              return (
                <AppCard
                  key={app.id}
                  app={app}
                  pinned={pinned}
                  pinDisabled={!pinned && pinnedIds.length >= MAX_PINNED_APPS}
                  onPin={handlePin}
                />
              );
            })}
          </div>
        </div>
      ) : (
        <div className="apps-empty">
          <Icon name="search" size={26} />
          <p>No apps match “{query}” in this category.</p>
          <button type="button" className="ui-button" onClick={() => updateParams('all', '')}>
            Clear filters
          </button>
        </div>
      )}
    </div>
  );
}
