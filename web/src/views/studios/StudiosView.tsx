import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useI18n } from '../../i18n';
import { Icon } from '../../ui/Icon';
import {
  STUDIO_CATALOG,
  STUDIO_CATEGORIES,
  type StudioCatalogEntry,
  type StudioCategoryId,
} from './studioCatalog';

function normalizeCategory(value: string | null): StudioCategoryId | 'all' {
  if (!value) return 'all';
  return STUDIO_CATEGORIES.some((category) => category.id === value)
    ? (value as StudioCategoryId)
    : 'all';
}

function matchesQuery(entry: StudioCatalogEntry, query: string): boolean {
  if (!query) return true;
  const category = STUDIO_CATEGORIES.find((item) => item.id === entry.category)?.title ?? '';
  return [entry.title, entry.headline, entry.description, entry.keywords ?? '', category]
    .join(' ')
    .toLowerCase()
    .includes(query);
}

export function StudiosView() {
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const category = normalizeCategory(searchParams.get('category'));
  const query = (searchParams.get('q') ?? '').trim();
  const normalizedQuery = query.toLowerCase();

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: STUDIO_CATALOG.length };
    for (const studio of STUDIO_CATALOG) {
      counts[studio.category] = (counts[studio.category] ?? 0) + 1;
    }
    return counts;
  }, []);

  const visibleStudios = useMemo(
    () =>
      STUDIO_CATALOG.filter(
        (studio) =>
          (category === 'all' || studio.category === category) &&
          matchesQuery(studio, normalizedQuery),
      ),
    [category, normalizedQuery],
  );

  function updateParams(nextCategory: StudioCategoryId | 'all', nextQuery: string) {
    const params: Record<string, string> = {};
    if (nextCategory !== 'all') params.category = nextCategory;
    if (nextQuery.trim()) params.q = nextQuery.trim();
    setSearchParams(params, { replace: true });
  }

  return (
    <div className="studios-shelf">
      <header className="studios-shelf-head">
        <p className="eyebrow">{t('studios.eyebrow')}</p>
        <h1>{t('studios.title')}</h1>
        <p className="studios-shelf-sub">{t('studios.subtitle')}</p>
      </header>

      <div className="studios-toolbar">
        <label className="studios-search">
          <span className="ui-sr-only">Search studios</span>
          <Icon name="search" size={18} />
          <input
            type="search"
            value={query}
            placeholder="Search studios"
            aria-label="Search studios"
            onChange={(event) => updateParams(category, event.target.value)}
          />
        </label>
        <div className="studios-chips" role="group" aria-label="Studio categories">
          <button
            type="button"
            className={`studios-chip ${category === 'all' ? 'is-active' : ''}`.trim()}
            aria-pressed={category === 'all'}
            onClick={() => updateParams('all', query)}
          >
            All studios <span className="studios-chip-count">{categoryCounts.all}</span>
          </button>
          {STUDIO_CATEGORIES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`studios-chip ${category === item.id ? 'is-active' : ''}`.trim()}
              aria-pressed={category === item.id}
              onClick={() => updateParams(item.id, query)}
            >
              {item.title} <span className="studios-chip-count">{categoryCounts[item.id] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>

      {visibleStudios.length === 0 ? (
        <div className="studios-empty">
          <Icon name="search" size={26} />
          <p>No studios match “{query}” in this category.</p>
          <button
            type="button"
            className="ui-button"
            onClick={() => updateParams('all', '')}
          >
            Clear filters
          </button>
        </div>
      ) : (
        STUDIO_CATEGORIES.map((section) => {
          const entries = visibleStudios.filter((studio) => studio.category === section.id);
          if (entries.length === 0) return null;
          const available = entries.filter((studio) => studio.status === 'available');
          const planned = entries.filter((studio) => studio.status === 'planned');
          return (
            <section
              key={section.id}
              className="studios-section"
              aria-label={t('studios.avatarStudios')}
              data-category={section.id}
            >
              <div className="studios-section-head">
                <div className="studios-section-head-row">
                  <div>
                    <h2>{section.title}</h2>
                    <p>{section.description}</p>
                  </div>
                  <span className="studios-category-count">
                    {available.length} available
                    {planned.length > 0 ? ` · ${planned.length} planned` : ''}
                  </span>
                </div>
              </div>

              {available.length > 0 && (
                <div className="studios-card-grid">
                  {available.map((studio) => (
                    <article
                      key={studio.id}
                      className="studios-card"
                      data-studio={studio.id}
                      data-status="available"
                    >
                      <span className="eyebrow">{studio.title}</span>
                      <h3>{studio.headline ?? studio.title}</h3>
                      <p>{studio.description}</p>
                      <Link className="ui-button ui-button-primary" to={studio.to ?? '/studios'}>
                        {t(studio.actionKey ?? 'studios.openOtherTools')}
                      </Link>
                    </article>
                  ))}
                </div>
              )}

              {planned.length > 0 && (
                <div className="studios-planned-group">
                  <p className="studios-planned-label">Planned studios</p>
                  <div className="studios-planned-grid">
                    {planned.map((studio) => (
                      <article
                        key={studio.id}
                        className="studios-card is-planned"
                        data-studio={studio.id}
                        data-status="planned"
                        aria-label={`${studio.title} — planned`}
                      >
                        <span className="eyebrow">Planned studio</span>
                        <h3>{studio.title}</h3>
                        <p>{studio.description}</p>
                        <span className="studios-plan-badge">Planned</span>
                      </article>
                    ))}
                  </div>
                </div>
              )}
            </section>
          );
        })
      )}

      <aside className="studios-labs-strip" aria-label={t('studios.otherTools')}>
        <div>
          <strong>{t('studios.otherTools')}</strong>
          <p>{t('studios.otherToolsSub')}</p>
        </div>
        <Link className="ui-button ui-button-primary" to="/tools">
          {t('studios.openOtherTools')}
        </Link>
      </aside>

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
