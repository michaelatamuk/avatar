import { useEffect, useState } from 'react';
import {
  captureInfo,
  captureSpaces,
  createCaptureSpace,
  reconstructCaptureSpace,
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
  const [reconstructingId, setReconstructingId] = useState<string | null>(null);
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

  async function handleReconstruct(spaceId: string) {
    if (reconstructingId) return;
    setReconstructingId(spaceId);
    setError(null);
    try {
      const reconstruction = await reconstructCaptureSpace(spaceId);
      setSpaces((previous) =>
        previous.map((space) =>
          space.id === spaceId ? { ...space, reconstruction } : space,
        ),
      );
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setReconstructingId(null);
    }
  }

  const reconstructionAvailable = Boolean(info?.reconstruction_available);

  return (
    <section className="creator-card capture-tour-panel" aria-label="Capture photo tours">
      <p className="eyebrow">Capture</p>
      <h2>Photo tour spaces</h2>
      <p className="field-hint">
        {info?.note ??
          '360 photo tour fallback, not 3D reconstruction. Upload up to 6 photos to build a self-contained HTML slideshow.'}
      </p>
      <p className="field-hint" role="status">
        <span className="imagine-badge">
          {reconstructionAvailable
            ? info?.reconstruction_label ?? 'Local depth point-cloud reconstruction'
            : 'Needs local capture reconstruction worker'}
        </span>{' '}
        {info?.reconstruction_note ??
          'Depth-based 3D reconstruction needs a local capture worker (Depth Anything V2 + trimesh); no fake 3D model is produced.'}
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
                </a>{' '}
                <button
                  type="button"
                  className="text-button"
                  disabled={!reconstructionAvailable || reconstructingId !== null}
                  title={
                    reconstructionAvailable
                      ? 'Reconstruct a depth-based 3D point-cloud GLB on the local worker'
                      : 'Needs local capture reconstruction worker'
                  }
                  onClick={() => void handleReconstruct(space.id)}
                >
                  {reconstructingId === space.id
                    ? 'Reconstructing 3D...'
                    : 'Reconstruct 3D point cloud'}
                </button>
                {space.reconstruction && (
                  <span className="field-hint">
                    {' '}
                    {space.reconstruction.point_count} points -{' '}
                    {space.reconstruction.view_count} view(s) -{' '}
                    <a href={space.reconstruction.download_url} download>
                      Download GLB
                    </a>
                  </span>
                )}
              </li>
            ))}
          </ul>
          {spaces.some((space) => space.reconstruction) && (
            <p className="creator-note">
              {spaces.find((space) => space.reconstruction)?.reconstruction?.note}
            </p>
          )}
          <p className="creator-note">
            360 photo tour fallback plus optional reconstruction (local COLMAP sparse SfM when enough
            views register, otherwise depth point-cloud GLB); no Gaussian splatting.
          </p>
        </div>
      )}
    </section>
  );
}
