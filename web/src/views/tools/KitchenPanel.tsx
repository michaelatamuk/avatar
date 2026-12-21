import { useEffect, useMemo, useState } from 'react';
import { kitchenInfo, suggestKitchen, type KitchenRecipe, type KitchenResult } from '../../api/kitchen';

const COMMON = [
  { id: 'eggs', label: 'Eggs', emoji: '🥚', tone: '#4a3f22', ink: '#ffe7a3' },
  { id: 'rice', label: 'Rice', emoji: '🍚', tone: '#3a332a', ink: '#f4e8d2' },
  { id: 'cheese', label: 'Cheese', emoji: '🧀', tone: '#4a3a18', ink: '#ffd36b' },
  { id: 'tomato', label: 'Tomato', emoji: '🍅', tone: '#4a2622', ink: '#ffb1a4' },
  { id: 'bread', label: 'Bread', emoji: '🍞', tone: '#3f3021', ink: '#f5d2a4' },
];

const DISH_EMOJI: Record<string, string> = {
  'scrambled-eggs': '🍳',
  'omelette-veg': '🍳',
  'fried-rice': '🍚',
  'chicken-rice': '🍛',
  'pasta-tomato': '🍝',
  'mushroom-pasta': '🍝',
  'tuna-pasta': '🥗',
  'potato-pan': '🥔',
  'veg-soup': '🍲',
  'bean-stew': '🍲',
  'cheese-toast': '🥪',
  pancakes: '🥞',
  'oat-bowl': '🥣',
  smoothie: '🥤',
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function dishEmoji(recipeId: string): string {
  return DISH_EMOJI[recipeId] ?? '🍽️';
}

function StepView({
  recipe,
  onBack,
}: {
  recipe: KitchenRecipe;
  onBack: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [seconds, setSeconds] = useState(300);
  const [running, setRunning] = useState(false);
  const steps = recipe.steps.length > 0 ? recipe.steps : ['Ready to serve.'];
  const done = index >= steps.length;

  useEffect(() => {
    if (!running || seconds <= 0) return;
    const id = window.setInterval(() => setSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(id);
  }, [running, seconds]);

  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');

  return (
    <div className="kitchen-step" aria-label="Cooking steps">
      <div className="kitchen-step-visual">
        <span>{dishEmoji(recipe.id)}</span>
      </div>
      <div className="kitchen-step-body">
        <div className="kitchen-step-meta">
          <button type="button" className="text-button" onClick={onBack}>
            ‹ {recipe.title}
          </button>
          <span>
            {done ? 'Done' : `${index + 1} / ${steps.length}`}
          </span>
        </div>
        <p className="kitchen-step-text">{done ? 'Готово! Приятного аппетита.' : steps[index]}</p>
        <div className="kitchen-step-controls">
          <button
            type="button"
            className="kitchen-timer"
            aria-label="Start or pause step timer"
            onClick={() => setRunning((value) => !value)}
          >
            <span className="kitchen-timer-icon" aria-hidden="true">◷</span>
            {mm}:{ss}
          </button>
          <div className="kitchen-step-nav">
            <button
              type="button"
              className="secondary-button"
              disabled={index === 0}
              onClick={() => setIndex((value) => Math.max(0, value - 1))}
            >
              Back
            </button>
            {!done ? (
              <button
                type="button"
                className="primary-button"
                onClick={() => setIndex((value) => value + 1)}
              >
                {index === steps.length - 1 ? 'Done' : 'Next'}
              </button>
            ) : (
              <button type="button" className="primary-button" onClick={onBack}>
                Other meals
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function KitchenPanel() {
  const [note, setNote] = useState(
    'Recipes are built locally from simple built-in templates; optional photo uses the local vision worker only.',
  );
  const [selected, setSelected] = useState<string[]>(['eggs', 'rice', 'cheese', 'tomato']);
  const [extraText, setExtraText] = useState('');
  const [dislikes, setDislikes] = useState('');
  const [noOnion, setNoOnion] = useState(true);
  const [maxMinutes, setMaxMinutes] = useState(20);
  const [servings, setServings] = useState(2);
  const [photo, setPhoto] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [result, setResult] = useState<KitchenResult | null>(null);
  const [activeRecipe, setActiveRecipe] = useState<KitchenRecipe | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    kitchenInfo()
      .then((data) => {
        if (!cancelled && data.note) setNote(data.note);
      })
      .catch(() => {
        // Static note is already honest; the backend validates the request.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!photo) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const selectedSummary = useMemo(
    () => [...selected, extraText.trim()].filter(Boolean).join(', '),
    [selected, extraText],
  );

  function toggleIngredient(id: string) {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
    setResult(null);
    setActiveRecipe(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || (!selectedSummary && !photo)) return;
    setBusy(true);
    setError(null);
    setActiveRecipe(null);
    try {
      const response = await suggestKitchen({
        ingredients: selectedSummary,
        dislikes: [noOnion ? 'onion' : '', dislikes.trim()].filter(Boolean).join(', '),
        maxMinutes,
        servings,
        photo,
      });
      setResult(response);
    } catch (caught) {
      setError(errorMessage(caught));
      setResult(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="creator-card kitchen-panel" aria-label="Fridge to dinner">
      <div className="kitchen-head">
        <h2>Что приготовить?</h2>
        <p>Из того, что уже есть дома</p>
      </div>

      <form className="kitchen-form" onSubmit={(event) => void handleSubmit(event)}>
        <div className="kitchen-input-row">
          <label className="kitchen-photo-tile">
            {previewUrl ? (
              <img src={previewUrl} alt="Fridge preview" />
            ) : (
              <span className="kitchen-fridge" aria-hidden="true">
                🧊
              </span>
            )}
            <span className="kitchen-photo-button">📷 Фото</span>
            <input
              aria-label="Fridge or food photo"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(event) => {
                setPhoto(event.target.files?.[0] ?? null);
                setResult(null);
                setError(null);
              }}
            />
          </label>

          <div className="kitchen-picker">
            <span className="kitchen-caption">Что есть</span>
            <div className="kitchen-chips">
              {COMMON.map((item) => {
                const active = selected.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`kitchen-chip${active ? ' is-active' : ''}`}
                    style={{ background: item.tone, color: item.ink }}
                    aria-pressed={active}
                    onClick={() => toggleIngredient(item.id)}
                  >
                    <span aria-hidden="true">{item.emoji}</span>
                    {item.label}
                  </button>
                );
              })}
            </div>
            <input
              className="kitchen-extra"
              aria-label="Extra ingredients"
              placeholder="или напиши: яйца, рис, сыр…"
              value={extraText}
              onChange={(event) => {
                setExtraText(event.target.value);
                setResult(null);
              }}
            />
            <div className="kitchen-toggles">
              <label className="kitchen-toggle">
                <span aria-hidden="true">◷</span>
                <select
                  aria-label="Minutes"
                  value={maxMinutes}
                  onChange={(event) => setMaxMinutes(Number(event.target.value))}
                >
                  <option value={10}>10 мин</option>
                  <option value={20}>20 мин</option>
                  <option value={30}>30 мин</option>
                  <option value={60}>60 мин</option>
                </select>
              </label>
              <label className="kitchen-toggle">
                <span aria-hidden="true">👥</span>
                <select
                  aria-label="Servings"
                  value={servings}
                  onChange={(event) => setServings(Number(event.target.value))}
                >
                  <option value={1}>1</option>
                  <option value={2}>2</option>
                  <option value={3}>3</option>
                  <option value={4}>4</option>
                </select>
              </label>
              <button
                type="button"
                className={`kitchen-toggle${noOnion ? ' is-active' : ''}`}
                aria-pressed={noOnion}
                onClick={() => setNoOnion((value) => !value)}
              >
                <span aria-hidden="true">⊘</span> без лука
              </button>
            </div>
            <label className="kitchen-extra-wrap">
              <span aria-hidden="true">✎</span>
              <input
                aria-label="Dislikes or restrictions"
                placeholder="не люблю рыбу, без острого…"
                value={dislikes}
                onChange={(event) => setDislikes(event.target.value)}
              />
            </label>
            <button
              type="submit"
              className="primary-button kitchen-submit"
              disabled={busy || (!selectedSummary && !photo)}
            >
              {busy ? 'Ищем…' : 'Показать блюда'}
            </button>
          </div>
        </div>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {result && !activeRecipe && (
        <div className="kitchen-results" aria-label="Recipe suggestions">
          {result.photo_note && <p className="kitchen-small-note">{result.photo_note}</p>}
          <div className="kitchen-result-head">
            <h3>Можно приготовить</h3>
            <span>
              {result.ingredients.length ? result.ingredients.join(' · ') : 'фото + текст'}
            </span>
          </div>
          <div className="kitchen-cards">
            {result.recipes.map((recipe) => {
              const used = recipe.used_ingredients.length;
              const dots = Math.min(5, Math.max(1, used + recipe.missing_ingredients.length));
              return (
                <button
                  key={recipe.id}
                  type="button"
                  className="kitchen-dish-card"
                  onClick={() => setActiveRecipe(recipe)}
                >
                  <span className="kitchen-dish-visual">
                    <span className="kitchen-time-badge">{recipe.minutes} мин</span>
                    <span className="kitchen-dish-emoji" aria-hidden="true">
                      {dishEmoji(recipe.id)}
                    </span>
                  </span>
                  <span className="kitchen-dish-title">{recipe.title}</span>
                  <span className="kitchen-dish-meta">
                    <span className="kitchen-dots" aria-hidden="true">
                      {Array.from({ length: dots }).map((_, index) => (
                        <i key={index} className={index < used ? 'is-on' : ''} />
                      ))}
                    </span>
                    <span aria-hidden="true">›</span>
                  </span>
                </button>
              );
            })}
          </div>
          <p className="kitchen-small-note kitchen-disclaimer">{result.note}</p>
        </div>
      )}

      {activeRecipe && <StepView recipe={activeRecipe} onBack={() => setActiveRecipe(null)} />}

      {!result && !activeRecipe && (
        <p className="kitchen-small-note kitchen-disclaimer">{note}</p>
      )}
    </section>
  );
}
