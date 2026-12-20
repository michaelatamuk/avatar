import { useEffect, useState } from 'react';
import { createDressTryOn, dressInfo, type DressInfo, type DressTryOn } from '../../api/dress';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function DressTryOnPanel() {
  const [info, setInfo] = useState<DressInfo | null>(null);
  const [person, setPerson] = useState<File | null>(null);
  const [garment, setGarment] = useState<File | null>(null);
  const [result, setResult] = useState<DressTryOn | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    dressInfo()
      .then((data) => {
        if (!cancelled) setInfo(data);
      })
      .catch((caught) => {
        if (!cancelled) setError(errorMessage(caught));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const unavailable = Boolean(info && !info.available);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!person || !garment || unavailable || busy) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await createDressTryOn({ person, garment }));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="creator-card dress-tryon-panel" aria-label="Dress try-on">
      <p className="eyebrow">Dress</p>
      <h2>Virtual try-on (worker-gated)</h2>
      <p className="field-hint">
        {info?.note ??
          'Dress try-on needs local try-on worker. No fake try-on is produced and no records are created when it is unavailable.'}
      </p>
      {unavailable && (
        <p className="creator-note" role="status">
          <span className="imagine-badge">Needs local try-on worker</span> Disabled until a local
          try-on worker is available. No fake try-on is produced and no record is created.
        </p>
      )}
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Person photo</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={unavailable}
            onChange={(event) => {
              setPerson(event.target.files?.[0] ?? null);
              setError(null);
            }}
          />
          {person && <span className="field-hint">{person.name}</span>}
        </label>
        <label className="field">
          <span className="field-label">Garment image</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={unavailable}
            onChange={(event) => {
              setGarment(event.target.files?.[0] ?? null);
              setError(null);
            }}
          />
          {garment && <span className="field-hint">{garment.name}</span>}
        </label>
        <div className="creator-actions">
          <button
            type="submit"
            className="primary-button"
            disabled={unavailable || busy || !person || !garment}
          >
            {busy ? 'Trying on...' : 'Try on garment'}
          </button>
        </div>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {result && (
        <div className="clean-result" aria-label="Dress try-on result">
          {result.image_url && (
            <img src={result.image_url} alt="Virtual try-on result" />
          )}
          <span className="imagine-badge">{result.label}</span>
          <p className="creator-note">{result.note}</p>
        </div>
      )}
    </section>
  );
}
