import { useEffect, useState } from 'react';
import {
  createRelightImage,
  relightPresets,
  type RelightPreset,
  type RelightRecord,
} from '../../api/relight';

const FALLBACK_PRESETS: RelightPreset[] = [
  { id: 'warm', title: 'Warm', description: 'Gentle amber warmth with a soft lift.' },
  { id: 'cool', title: 'Cool', description: 'Clean blue-hour coolness.' },
  { id: 'golden', title: 'Golden hour', description: 'Richer golden sunlight.' },
  { id: 'soft-studio', title: 'Soft studio', description: 'Bright, even studio light.' },
  { id: 'noir', title: 'Noir', description: 'Black-and-white with stronger contrast.' },
];

const FALLBACK_NOTE =
  'Pillow colour grade; real relighting needs local IC-Light/SwitchLight worker';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function RelightPanel({ compact = false }: { compact?: boolean }) {
  const [presets, setPresets] = useState<RelightPreset[]>(FALLBACK_PRESETS);
  const [preset, setPreset] = useState('warm');
  const [note, setNote] = useState(FALLBACK_NOTE);
  const [image, setImage] = useState<File | null>(null);
  const [result, setResult] = useState<RelightRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    relightPresets()
      .then((data) => {
        if (cancelled) return;
        if (data.presets?.length) {
          setPresets(data.presets);
          setPreset((current) =>
            data.presets.some((item) => item.id === current)
              ? current
              : (data.presets[0]?.id ?? current),
          );
        }
        if (data.note) setNote(data.note);
      })
      .catch(() => {
        // Keep static presets; the backend still validates presets and surfaces honest errors.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedPreset = presets.find((item) => item.id === preset) ?? null;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!image || busy) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await createRelightImage({ image, preset }));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className={`creator-card relight-panel${compact ? ' is-compact' : ''}`}
      aria-label="Relight"
    >
      <p className="eyebrow">Wave 3 - Relight</p>
      <h2>Relight a photo locally</h2>
      <p className="field-hint">{note}</p>
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Image to relight</span>
          <input
            aria-label="Image to relight"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={busy}
            onChange={(event) => {
              setImage(event.target.files?.[0] ?? null);
              setResult(null);
              setError(null);
            }}
          />
          {image && <span className="field-hint">{image.name}</span>}
        </label>
        <label className="field">
          <span className="field-label">Relight preset</span>
          <select
            aria-label="Relight preset"
            value={preset}
            onChange={(event) => setPreset(event.target.value)}
          >
            {presets.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
          {selectedPreset && <span className="field-hint">{selectedPreset.description}</span>}
        </label>
        <div className="creator-actions">
          <button type="submit" className="primary-button" disabled={busy || !image}>
            {busy ? 'Grading locally...' : 'Apply local relight'}
          </button>
        </div>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {result && (
        <div className="scan-result" aria-label="Relight result">
          <div className="creator-result-head">
            <div>
              <strong>{result.filename}</strong>
              <p className="field-hint">
                {result.preset_title} - {result.width} x {result.height} px -{' '}
                {(result.bytes / 1024).toFixed(1)} KB - PNG
              </p>
            </div>
            <span className="imagine-badge">{result.label}</span>
          </div>
          <img className="relight-preview" src={result.image_url} alt="Relit image" />
          <p className="creator-note">{result.note}</p>
          <div className="creator-actions">
            <a className="secondary-button" href={result.download_url} download={`${result.id}.png`}>
              Download PNG
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
