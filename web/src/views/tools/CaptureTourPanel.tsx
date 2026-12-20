import { useEffect, useState } from 'react';
import {
  captureInfo,
  captureSpaces,
  createCaptureSpace,
  type CaptureInfo,
  type CaptureSpace,
} from '../../api/capture';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function CaptureTourPanel() {
  const [info, setInfo] = useState<CaptureInfo | null>(null);
  const [spaces, setSpaces] = useState<CaptureSpace[]>([]);
  const [title, setTitle] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([captureInfo().catch(() => null), captureSpaces()])
      .then(([infoData, spaceData]) => {
        if (cancelled) return;
        setInfo(infoData);
        setSpaces(spaceData.spaces);
      })
      .catch((caught) => {
        if (!cancelled) setError(errorMessage(caught));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (photos.length === 0 || busy) return;
    if (photos.length > 6) {
      setError('Upload up to 6 photos for a photo tour');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const space = await createCaptureSpace({ title, photos });
      setSpaces((previous) => [space, ...previous]);
      setTitle('');
      setPhotos([]);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="creator-card capture-tour-panel" aria-label="Capture photo tours">
      <p className="eyebrow">Capture</p>
      <h2>Photo tour spaces</h2>
      <p className="field-hint">
        {info?.note ??
          '360 photo tour fallback, not 3D reconstruction. Upload up to 6 photos to build a self-contained HTML slideshow.'}
      </p>
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Tour title</span>
          <input
            value={title}
            maxLength={120}
            placeholder="e.g. Garden walk"
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className="field">
          <span className="field-label">Photos (up to 6)</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            onChange={(event) => {
              setPhotos(Array.from(event.target.files ?? []));
              setError(null);
            }}
          />
          {photos.length > 0 && (
            <span className="field-hint">{photos.map((photo) => photo.name).join(', ')}</span>
          )}
        </label>
        <div className="creator-actions">
          <button type="submit" className="primary-button" disabled={busy || photos.length === 0}>
            {busy ? 'Building photo tour...' : 'Create photo tour'}
          </button>
        </div>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {spaces.length > 0 && (
        <div className="clean-result" aria-label="Photo tour list">
          <strong>Saved photo tours</strong>
          <ul className="tt-log">
            {spaces.map((space) => (
              <li key={space.id}>
                <span>
                  {space.title} · {space.photo_count} photo(s) · {space.label}
                </span>{' '}
                <a
                  className="text-button"
                  href={space.page_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open photo tour
                </a>
              </li>
            ))}
          </ul>
          <p className="creator-note">
            360 photo tour fallback, not 3D reconstruction. Opens a self-contained HTML page.
          </p>
        </div>
      )}
    </section>
  );
}
