import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  APP_CATALOG,
  APP_CATEGORIES,
  MAX_PINNED_APPS,
  type AppCatalogEntry,
  type AppCategoryId,
} from '../../apps/catalog';
import { togglePinnedApp, usePinnedApps } from '../../state/appPrefs';
import { Icon } from '../../ui/Icon';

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
}: {
  app: AppCatalogEntry;
  pinned: boolean;
  pinDisabled: boolean;
  onPin: (app: AppCatalogEntry) => void;
}) {
  const categoryTitle =
    APP_CATEGORIES.find((category) => category.id === app.category)?.title ?? '';
  return (
    <article
      className="studios-card apps-studios-card"
      data-app={app.id}
      data-category={app.category}
    >
      <div className="apps-studios-head">
        <span className="eyebrow">
          <Icon name={app.icon} size={15} /> {categoryTitle}
        </span>
        <button
          type="button"
          className="apps-studios-pin"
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
      </div>
      <h3>{app.title}</h3>
      <p>{app.description}</p>
      <Link className="ui-button ui-button-primary" to={app.to}>
        {app.cta ?? `Open ${app.title}`}
      </Link>
    </article>
  );
}

export function AppsHubView() {
  const [searchParams, setSearchParams] = useSearchParams();
  const category = normalizeCategory(searchParams.get('category'));
  const query = (searchParams.get('q') ?? '').trim();
  const pinnedIds = usePinnedApps();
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

  const hasResults = visibleApps.length > 0;

  return (
    <div className="studios-shelf apps-hub">
      <header className="studios-shelf-head">
        <p className="eyebrow apps-eyebrow">
          <span className="apps-eyebrow-dot" aria-hidden="true" />
          Avatar Apps
        </p>
        <h1>Choose an app</h1>
        <p className="studios-shelf-sub">
          Choose an app to open on this computer.
        </p>
      </header>

      <div className="studios-toolbar">
        <label className="studios-search">
          <span className="ui-sr-only">Search apps</span>
          <Icon name="search" size={18} />
          <input
            type="search"
            value={query}
            placeholder="Search apps"
            aria-label="Search apps"
            onChange={(event) => updateParams(category, event.target.value)}
          />
        </label>
        <div className="studios-chips" role="group" aria-label="App categories">
          <button
            type="button"
            className={`studios-chip ${category === 'all' ? 'is-active' : ''}`.trim()}
            aria-pressed={category === 'all'}
            onClick={() => updateParams('all', query)}
          >
            All apps <span className="studios-chip-count">{categoryCounts.all}</span>
          </button>
          {APP_CATEGORIES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`studios-chip ${category === item.id ? 'is-active' : ''}`.trim()}
              aria-pressed={category === item.id}
              title={item.description}
              onClick={() => updateParams(item.id, query)}
            >
              {item.title} <span className="studios-chip-count">{categoryCounts[item.id] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <p className="field-hint apps-notice" role="status">
          {notice}
        </p>
      )}

      {hasResults ? (
        <div aria-label="Apps" className="apps-sections">
          {APP_CATEGORIES.map((section) => {
            const entries = visibleApps.filter((app) => app.category === section.id);
            if (entries.length === 0) return null;
            return (
              <section key={section.id} className="studios-section" data-category={section.id}>
                <div className="studios-section-head">
                  <div className="studios-section-head-row">
                    <div>
                      <h2>{section.title}</h2>
                      <p>{section.description}</p>
                    </div>
                    <span className="studios-category-count">{entries.length} available</span>
                  </div>
                </div>
                <div className="studios-card-grid">
                  {entries.map((app) => {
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
              </section>
            );
          })}
        </div>
      ) : (
        <div className="studios-empty">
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
