import { useEffect, useRef, useState } from 'react';
import {
  avatar3dInfo,
  avatar3dModels,
  createAvatar3dModel,
  type Avatar3DInfo,
  type Avatar3DModel,
} from '../../api/avatar3d';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

const FALLBACK_NOTE =
  'Single-photo 3D head/body and rigged animation need a local avatar-3d worker (PIFuHD/ECON/TeCH/SMPL-X); static GLB models use the local TripoSR sculpt worker when available, otherwise creation returns an honest 422.';
const FALLBACK_RIGGED_NOTE =
  'Rigged 3D avatar animation needs local avatar-3d worker (PIFuHD/ECON/TeCH/SMPL-X); no fake rig or animated avatar clip is produced.';
const FALLBACK_VIEWER_NOTE =
  'Viewer/export: static GLB download and source-portrait preview only; a live rigged 3D viewer and animated 3D avatar clips need a local avatar-3d worker.';
const FALLBACK_CREATE_MESSAGE =
  '3D avatar model generation needs local TripoSR sculpt worker; no fake 3D model was produced.';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function Avatar3DPanel({ compact = false }: { compact?: boolean }) {
  const [info, setInfo] = useState<Avatar3DInfo | null>(null);
  const [models, setModels] = useState<Avatar3DModel[]>([]);
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([avatar3dInfo(), avatar3dModels()])
      .then(([infoData, modelData]) => {
        if (cancelled) return;
        setInfo(infoData);
        setModels(modelData.models ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  function choosePhoto(file: File | null) {
    setError(null);
    if (!file) {
      setPhoto(null);
      return;
    }
    if (file.type && !PHOTO_TYPES.includes(file.type)) {
      setError('Choose a JPG, PNG or WebP portrait photo.');
      setPhoto(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError('That portrait is larger than 8 MB. Choose a smaller one.');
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

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!photo || busy) return;
    if (info && !info.sculpt_available) return;
    setBusy(true);
    setError(null);
    try {
      const record = await createAvatar3dModel(photo);
      setModels((current) => [record, ...current]);
      clearPhoto();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  const sculptAvailable = Boolean(info?.sculpt_available);
  const riggedAvailable = Boolean(info?.rigged_avatar_available);
  const createDisabled = busy || !photo || (info !== null && !sculptAvailable);
  const note = info?.note ?? FALLBACK_NOTE;
  const riggedNote = info?.rigged_note ?? FALLBACK_RIGGED_NOTE;
  const viewerNote = info?.viewer_note ?? FALLBACK_VIEWER_NOTE;
  const createMessage = info?.create_message ?? FALLBACK_CREATE_MESSAGE;

  return (
    <section
      className={`creator-card avatar3d-panel${compact ? ' is-compact' : ''}`}
      aria-label="Avatar 3D"
    >
      <p className="eyebrow">Wave 3 - Avatar 3D</p>
      <h2>Create a 3D avatar from a portrait</h2>
      <p className="field-hint" role="status">
        <span className="imagine-badge">
          {riggedAvailable
            ? 'Rigged worker advertised'
            : sculptAvailable
              ? 'Static GLB via TripoSR sculpt worker'
              : 'Needs local TripoSR sculpt worker'}
        </span>{' '}
        {note}
      </p>
      <p className="field-hint">{viewerNote}</p>
      <p className="creator-note">{riggedNote}</p>

      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Portrait photo</span>
          <input
            ref={fileInputRef}
            aria-label="Portrait photo for 3D avatar"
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
        </label>
        <div className="creator-actions">
          <button
            type="submit"
            className="primary-button"
            disabled={createDisabled}
            title={sculptAvailable ? undefined : createMessage}
          >
            {busy ? 'Creating 3D avatar...' : 'Create 3D avatar'}
          </button>
          {info && !sculptAvailable && <span className="field-hint">{createMessage}</span>}
        </div>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="scan-result" aria-label="Avatar 3D models">
        {models.length === 0 ? (
          <p className="field-hint">
            No 3D avatars yet. A static GLB model appears here after the local TripoSR sculpt worker
            creates it.
          </p>
        ) : (
          <ul className="creator-list">
            {models.map((model) => (
              <li key={model.id} className="clean-result">
                <div className="clean-result-head">
                  <div>
                    <strong>{model.filename || model.id}</strong>
                    <p className="field-hint">
                      {model.format.toUpperCase()} · {model.width ?? 0}×{model.height ?? 0} ·{' '}
                      {Math.max(1, Math.round((model.bytes ?? 0) / 1024))} KB
                    </p>
                  </div>
                  <span className="imagine-badge">{model.label}</span>
                </div>
                {model.preview_url && (
                  <div className="sculpt-preview">
                    <img src={model.preview_url} alt={`Source portrait for ${model.id}`} />
                  </div>
                )}
                {model.note && <p className="creator-note">{model.note}</p>}
                {model.rigged_note && <p className="creator-note">{model.rigged_note}</p>}
                <div className="creator-actions">
                  <a
                    className="primary-button"
                    href={model.glb_url || model.download_url}
                    download={model.filename || undefined}
                  >
                    Download GLB
                  </a>
                  {model.preview_url && (
                    <a
                      className="text-button"
                      href={model.preview_url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Source portrait
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
