import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  createCutoutImage,
  cutoutImageBlob,
  cutoutImages,
  cutoutInfo,
  deleteCutoutImage,
  type CutoutImage,
  type CutoutInfo,
} from '../../api/cutout';
import { Icon } from '../../ui/Icon';
import { triggerBlobDownload } from '../studios/utils';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function CutoutTool() {
  const [info, setInfo] = useState<CutoutInfo | null>(null);
  const [images, setImages] = useState<CutoutImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([cutoutInfo(), cutoutImages()])
      .then(([infoData, imageData]) => {
        if (cancelled) return;
        setInfo(infoData);
        setImages(imageData.images);
        setSelectedId((current) => current ?? imageData.images[0]?.id ?? null);
      })
      .catch((caught) => {
        if (!cancelled) setError(errorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selected = useMemo(
    () => images.find((image) => image.id === selectedId) ?? null,
    [images, selectedId],
  );

  useEffect(() => {
    setActionError(null);
    setStatusMessage(null);
  }, [selected?.id]);

  function choosePhoto(file: File | null) {
    setError(null);
    if (!file) {
      setPhoto(null);
      return;
    }
    if (file.type && !PHOTO_TYPES.includes(file.type)) {
      setError('Choose a JPG, PNG or WebP photo.');
      setPhoto(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError('That photo is larger than 8 MB. Choose a smaller one.');
      setPhoto(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setPhoto(file);
  }

  function clearPhoto() {
    setPhoto(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleCutout(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !photo) return;
    setBusy(true);
    setError(null);
    setActionError(null);
    setStatusMessage(null);
    try {
      const record = await createCutoutImage(photo);
      setImages((previous) => [record, ...previous]);
      setSelectedId(record.id);
      clearPhoto();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(imageId: string) {
    setError(null);
    setActionError(null);
    setStatusMessage(null);
    try {
      await deleteCutoutImage(imageId);
      const remaining = images.filter((image) => image.id !== imageId);
      setImages(remaining);
      if (selectedId === imageId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleDownload() {
    if (!selected) return;
    setActionError(null);
    setStatusMessage(null);
    try {
      const blob = await cutoutImageBlob(selected.id);
      triggerBlobDownload(blob, `avatar-cutout-${selected.id}.png`);
      setStatusMessage('Cutout downloaded.');
    } catch (caught) {
      setActionError(errorMessage(caught));
    }
  }

  return (
    <div className="creator-studio cutout-tool">
      <div className="studios-breadcrumb">
        <Link to="/tools">← Other tools</Link>
      </div>
      <header className="studios-view-head">
        <p className="eyebrow">Cutout · Other tools</p>
        <h1>Cut out a person or object.</h1>
        <p className="studios-shelf-sub">
          Remove the background and get a transparent PNG. Runs on this machine — the built-in
          cutout handles plain backgrounds, and the local worker handles complex photos.
        </p>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="field-hint">Opening Cutout…</p>}

      <div className="creator-grid imagine-grid">
        <section className="creator-card" aria-label="Cutout form">
          <p className="eyebrow">Step 1</p>
          <h2>Choose a photo</h2>
          <form className="creator-form" onSubmit={(event) => void handleCutout(event)}>
            <div className="field">
              <label className="field-label" htmlFor="cutout-photo">
                Photo for cutout
              </label>
              <input
                id="cutout-photo"
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => choosePhoto(event.target.files?.[0] ?? null)}
              />
              {photo && (
                <span className="field-hint">
                  {photo.name}{' '}
                  <button type="button" className="text-button" onClick={clearPhoto}>
                    Remove
                  </button>
                </span>
              )}
            </div>

            <p className="creator-note">
              {info?.note ??
                'Cutout runs only on this machine: a local segmentation worker when available, otherwise a built-in Pillow cutout for uniform backgrounds. No cloud image service is called.'}
            </p>

            <div className="creator-actions">
              <button type="submit" className="primary-button" disabled={busy || !photo}>
                {busy ? 'Cutting out locally…' : 'Remove background'}
              </button>
              <Link className="text-button" to="/imagine">
                Open Imagine
              </Link>
            </div>
          </form>
        </section>

        <section className="creator-card creator-result" aria-label="Cutout result">
          <div className="creator-result-head">
            <div>
              <p className="eyebrow">Step 2</p>
              <h2>Transparent cutout</h2>
            </div>
            {selected && <span className="imagine-badge imagine-badge-ai">{selected.label}</span>}
          </div>

          {actionError && (
            <p className="form-error" role="alert">
              {actionError}
            </p>
          )}
          {statusMessage && (
            <p className="settings-saved" role="status">
              {statusMessage}
            </p>
          )}

          {selected ? (
            <>
              <div className="image-compare">
                <figure>
                  <img
                    src={selected.original_url}
                    alt={`Original photo: ${selected.original_width}×${selected.original_height}`}
                  />
                  <figcaption>
                    Before · {selected.original_width}×{selected.original_height}
                  </figcaption>
                </figure>
                <figure>
                  <div className="checkerboard">
                    <img
                      src={selected.image_url}
                      alt={`Cutout with transparent background: ${selected.width}×${selected.height}`}
                    />
                  </div>
                  <figcaption>
                    After · {selected.width}×{selected.height}
                  </figcaption>
                </figure>
              </div>
              <div className="imagine-badges">
                <span className="imagine-badge">{selected.mode_title}</span>
                <span className="imagine-badge">
                  {selected.generator === 'worker-model' ? 'Local cutout model' : 'Local Pillow'}
                </span>
              </div>
              <p className="creator-note">{selected.note}</p>
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => void handleDownload()}
                >
                  Download PNG
                </button>
                <button
                  type="button"
                  className="ui-button"
                  onClick={() => void handleDelete(selected.id)}
                >
                  Delete
                </button>
              </div>
            </>
          ) : (
            <div className="imagine-empty">
              <Icon name="image" size={30} />
              <p>No cutout yet. Pick a photo and press Remove background.</p>
            </div>
          )}
        </section>
      </div>

      {images.length > 0 && (
        <section className="creator-card imagine-gallery-card" aria-label="Cutout gallery">
          <div className="creator-result-head">
            <div>
              <p className="eyebrow">Gallery</p>
              <h2>Cut out on this machine</h2>
            </div>
            <span className="field-hint">{images.length} saved</span>
          </div>
          <div className="imagine-gallery">
            {images.map((image) => (
              <button
                key={image.id}
                type="button"
                className={`imagine-thumb ${image.id === selectedId ? 'is-active' : ''}`.trim()}
                onClick={() => setSelectedId(image.id)}
                aria-label={`Open cutout: ${image.width}×${image.height}`}
                aria-pressed={image.id === selectedId}
              >
                <div className="checkerboard">
                  <img src={image.image_url} alt="" />
                </div>
                <span>
                  {image.mode_title} · {image.width}×{image.height}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
