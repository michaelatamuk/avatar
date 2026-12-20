import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  createEnhanceImage,
  deleteEnhanceImage,
  enhanceCatalog,
  enhanceImageBlob,
  enhanceImages,
  type EnhanceCatalog,
  type EnhanceImage,
  type EnhanceMode,
} from '../../api/enhance';
import { Icon } from '../../ui/Icon';
import { triggerBlobDownload } from '../studios/utils';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const FALLBACK_MODES: EnhanceMode[] = [
  { id: 'upscale2', title: 'Upscale ×2', description: 'Double the resolution with crisp edges.' },
  {
    id: 'upscale4',
    title: 'Upscale ×4',
    description: 'Quadruple the resolution for print or large screens.',
  },
  {
    id: 'restore',
    title: 'Sharpen & restore',
    description: 'Soften noise, improve contrast and sharpen details.',
  },
  {
    id: 'colorize',
    title: 'Colorize (needs local worker)',
    description: 'Add natural color with the local enhance worker; not available offline.',
  },
];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function EnhanceTool() {
  const [catalog, setCatalog] = useState<EnhanceCatalog | null>(null);
  const [images, setImages] = useState<EnhanceImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [photo, setPhoto] = useState<File | null>(null);
  const [mode, setMode] = useState('upscale2');
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([enhanceCatalog(), enhanceImages()])
      .then(([catalogData, imageData]) => {
        if (cancelled) return;
        setCatalog(catalogData);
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

  const modes = catalog?.modes?.length ? catalog.modes : FALLBACK_MODES;
  const selected = useMemo(
    () => images.find((image) => image.id === selectedId) ?? null,
    [images, selectedId],
  );
  const modeDescription = modes.find((item) => item.id === mode)?.description ?? '';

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

  async function handleEnhance(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !photo) return;
    setBusy(true);
    setError(null);
    setActionError(null);
    setStatusMessage(null);
    try {
      const record = await createEnhanceImage({ image: photo, mode });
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
      await deleteEnhanceImage(imageId);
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
      const blob = await enhanceImageBlob(selected.id);
      triggerBlobDownload(blob, `avatar-enhance-${selected.id}.png`);
      setStatusMessage('Image downloaded.');
    } catch (caught) {
      setActionError(errorMessage(caught));
    }
  }

  return (
    <div className="creator-studio enhance-tool">
      <div className="studios-breadcrumb">
        <Link to="/tools">← Other tools</Link>
      </div>
      <header className="studios-view-head">
        <p className="eyebrow">Enhance · Other tools</p>
        <h1>Make old or small photos sharper.</h1>
        <p className="studios-shelf-sub">
          Upscale a photo ×2 or ×4, or give it a gentle restore pass. Everything is processed on
          this machine — no cloud image service is called.
        </p>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="field-hint">Opening Enhance…</p>}

      <div className="creator-grid imagine-grid">
        <section className="creator-card" aria-label="Enhance form">
          <p className="eyebrow">Step 1</p>
          <h2>Pick a photo and mode</h2>
          <form className="creator-form" onSubmit={(event) => void handleEnhance(event)}>
            <div className="field">
              <label className="field-label" htmlFor="enhance-photo">
                Photo to enhance
              </label>
              <input
                id="enhance-photo"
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

            <label className="field">
              <span className="field-label">Mode</span>
              <select value={mode} onChange={(event) => setMode(event.target.value)}>
                {modes.map((item) => (
                  <option
                    key={item.id}
                    value={item.id}
                    disabled={
                      item.id === 'colorize' && !catalog?.worker?.worker_enhance_available
                    }
                  >
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
            {modeDescription && <p className="field-hint">{modeDescription}</p>}

            <p className="creator-note">
              {catalog?.note ??
                'Enhance runs only on this machine: a local image worker when available, otherwise built-in Pillow upscaling and sharpening. No cloud image service is called.'}
            </p>

            <div className="creator-actions">
              <button type="submit" className="primary-button" disabled={busy || !photo}>
                {busy ? 'Enhancing locally…' : 'Enhance photo'}
              </button>
              <Link className="text-button" to="/imagine">
                Open Imagine
              </Link>
            </div>
          </form>
        </section>

        <section className="creator-card creator-result" aria-label="Enhance result">
          <div className="creator-result-head">
            <div>
              <p className="eyebrow">Step 2</p>
              <h2>Before and after</h2>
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
                  <img
                    src={selected.image_url}
                    alt={`Enhanced photo: ${selected.width}×${selected.height}`}
                  />
                  <figcaption>
                    After · {selected.width}×{selected.height}
                  </figcaption>
                </figure>
              </div>
              <div className="imagine-badges">
                <span className="imagine-badge">{selected.mode_title}</span>
                <span className="imagine-badge">
                  {selected.generator === 'worker-model' ? 'Local enhance model' : 'Local Pillow'}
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
              <p>No enhanced photo yet. Pick a photo and a mode, then press Enhance photo.</p>
            </div>
          )}
        </section>
      </div>

      {images.length > 0 && (
        <section className="creator-card imagine-gallery-card" aria-label="Enhance gallery">
          <div className="creator-result-head">
            <div>
              <p className="eyebrow">Gallery</p>
              <h2>Enhanced on this machine</h2>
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
                aria-label={`Open enhanced photo: ${image.mode_title} ${image.width}×${image.height}`}
                aria-pressed={image.id === selectedId}
              >
                <img src={image.image_url} alt="" />
                <span>
                  {image.mode_title} · {image.original_width}×{image.original_height} →{' '}
                  {image.width}×{image.height}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
