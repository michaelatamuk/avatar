import { useEffect, useState } from 'react';
import { kitchenInfo, suggestKitchen, type KitchenResult } from '../../api/kitchen';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function KitchenPanel() {
  const [note, setNote] = useState(
    'Recipes are built locally from simple built-in templates; optional photo uses the local vision worker only.',
  );
  const [ingredients, setIngredients] = useState('');
  const [dislikes, setDislikes] = useState('');
  const [maxMinutes, setMaxMinutes] = useState(30);
  const [servings, setServings] = useState(2);
  const [photo, setPhoto] = useState<File | null>(null);
  const [result, setResult] = useState<KitchenResult | null>(null);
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

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || (!ingredients.trim() && !photo)) return;
    setBusy(true);
    setError(null);
    try {
      setResult(
        await suggestKitchen({
          ingredients,
          dislikes,
          maxMinutes,
          servings,
          photo,
        }),
      );
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="creator-card" aria-label="Fridge to dinner">
      <p className="eyebrow">Kitchen helper</p>
      <h2>What can I cook from what I have?</h2>
      <p className="field-hint">{note}</p>
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Ingredients you have</span>
          <textarea
            aria-label="Ingredients you have"
            rows={3}
            maxLength={1200}
            placeholder="eggs, rice, onion, cheese, tomato"
            value={ingredients}
            onChange={(event) => setIngredients(event.target.value)}
          />
        </label>
        <label className="field">
          <span className="field-label">Fridge or food photo (optional)</span>
          <input
            aria-label="Fridge or food photo"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(event) => {
              setPhoto(event.target.files?.[0] ?? null);
              setError(null);
            }}
          />
          {photo && <span className="field-hint">{photo.name}</span>}
        </label>
        <div className="mv-scene-row">
          <label className="field">
            <span className="field-label">Dislikes or restrictions</span>
            <input
              aria-label="Dislikes or restrictions"
              placeholder="no onion, no fish"
              value={dislikes}
              onChange={(event) => setDislikes(event.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">Minutes</span>
            <select
              aria-label="Minutes"
              value={maxMinutes}
              onChange={(event) => setMaxMinutes(Number(event.target.value))}
            >
              <option value={10}>10 minutes</option>
              <option value={20}>20 minutes</option>
              <option value={30}>30 minutes</option>
              <option value={60}>60 minutes</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Servings</span>
            <select
              aria-label="Servings"
              value={servings}
              onChange={(event) => setServings(Number(event.target.value))}
            >
              <option value={1}>1</option>
              <option value={2}>2</option>
              <option value={4}>4</option>
              <option value={6}>6</option>
            </select>
          </label>
        </div>
        <div className="creator-actions">
          <button
            type="submit"
            className="primary-button"
            disabled={busy || (!ingredients.trim() && !photo)}
          >
            {busy ? 'Looking in the fridge...' : 'Suggest 3 meals'}
          </button>
        </div>
      </form>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {result && (
        <div className="scan-result" aria-label="Recipe suggestions">
          <p className="field-hint">
            Recognized: {result.ingredients.length ? result.ingredients.join(', ') : 'none from the list'}
            {result.unknown_ingredient_text ? ` (also: ${result.unknown_ingredient_text})` : ''}
            {result.dislikes.length ? ` - without: ${result.dislikes.join(', ')}` : ''}
          </p>
          {result.photo_note && <p className="field-hint">{result.photo_note}</p>}
          <div className="studios-card-grid">
            {result.recipes.map((recipe) => (
              <article key={recipe.id} className="studios-card" data-recipe={recipe.id}>
                <span className="eyebrow">{recipe.minutes} min - {recipe.servings} serving(s)</span>
                <h3>{recipe.title}</h3>
                {recipe.used_ingredients.length > 0 && (
                  <p className="field-hint">Using: {recipe.used_ingredients.join(', ')}</p>
                )}
                {recipe.missing_ingredients.length > 0 && (
                  <p className="field-hint">You may need: {recipe.missing_ingredients.join(', ')}</p>
                )}
                <ol className="tt-log">
                  {recipe.steps.map((step, index) => (
                    <li key={index}>{step}</li>
                  ))}
                </ol>
                <p className="field-hint">{recipe.label}</p>
              </article>
            ))}
          </div>
          <p className="creator-note">{result.note}</p>
        </div>
      )}
    </section>
  );
}
