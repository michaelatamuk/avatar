import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  createSculptModel,
  deleteSculptModel,
  downloadSculptFile,
  sculptInfo,
  sculptModels,
  type SculptInfo,
  type SculptModel,
} from '../../api/sculpt';
import { triggerBlobDownload } from '../studios/utils';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function SculptTool() {
  const [info, setInfo] = useState<SculptInfo | null>(null);
  const [models, setModels] = useState<SculptModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState('turntable');
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([sculptInfo(), sculptModels()])
      .then(([infoData, modelData]) => {
        if (cancelled) return;
        setInfo(infoData);
        if (infoData.modes[0]?.id) setMode(infoData.modes[0].id);
        setModels(modelData.models);
        setSelectedId((current) => current ?? modelData.models[0]?.id ?? null);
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
    () => models.find((item) => item.id === selectedId) ?? models[0] ?? null,
    [models, selectedId],
  );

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

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!photo || busy) return;
    if (mode === 'model' && !info?.model_available) return;
    setBusy(true);
    setError(null);
    try {
      const record = await createSculptModel({ image: photo, mode });
      setModels((previous) => [record, ...previous]);
      setSelectedId(record.id);
      clearPhoto();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(modelId: string) {
    setError(null);
    try {
      await deleteSculptModel(modelId);
      const remaining = models.filter((item) => item.id !== modelId);
      setModels(remaining);
      if (selectedId === modelId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleDownload() {
    if (!selected) return;
    try {
      triggerBlobDownload(await downloadSculptFile(selected), selected.filename);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  const modelDisabled = mode === 'model' && !info?.model_available;

  return (
    <div className="studio-page tools-page">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Other tools · Sculpt</p>
          <h1>Turn a photo into a turntable preview</h1>
          <p className="studio-lede">
            Make a local animated 2.5D turntable GIF from a photo, or generate a real GLB mesh
            when the local TripoSR worker is available. Nothing leaves this machine.
          </p>
        </div>
        <Link className="text-button" to="/tools">
          All tools
        </Link>
      </div>

      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="field-hint">Opening Sculpt…</p>}

      <div className="creator-grid">
        <section className="creator-card" aria-label="Sculpt form">
          <p className="eyebrow">Step 1</p>
          <h2>Upload a photo</h2>
          <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
            <label className="field">
              <span className="field-label">Photo</span>
              <input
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
            </label>

            <fieldset className="field">
              <legend className="field-label">What should Sculpt make?</legend>
              <div className="preset-grid" role="radiogroup" aria-label="Sculpt mode">
                {(info?.modes ?? []).map((item) => {
                  const disabled = item.id === 'model' && !info?.model_available;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={mode === item.id}
                      disabled={disabled}
                      className={`preset-card ${mode === item.id ? 'is-active' : ''}`.trim()}
                      onClick={() => setMode(item.id)}
                    >
                      <strong>
                        {item.title}
                        {disabled ? ' · needs local worker' : ''}
                      </strong>
                      <span>{item.description}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {info && <p className="creator-note">{info.note}</p>}
            {info?.worker.worker_sculpt_available && (
              <p className="field-hint">
                Local sculpt worker ready: {info.worker.worker_model || 'TripoSR'}
              </p>
            )}

            <div className="creator-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={busy || !photo || modelDisabled}
              >
                {busy
                  ? 'Sculpting locally…'
                  : mode === 'model'
                    ? 'Make GLB model'
                    : 'Make turntable GIF'}
              </button>
              <span className="field-hint">
                {mode === 'model'
                  ? info?.model_available
                    ? 'Runs on the local TripoSR worker.'
                    : 'GLB needs the local TripoSR worker; the 2.5D turntable works offline.'
                  : 'Built-in Pillow renderer, no worker needed.'}
              </span>
            </div>
          </form>
        </section>

        <section className="creator-card" aria-label="Sculpt result">
          <p className="eyebrow">Step 2</p>
          <h2>Preview and download</h2>
          {selected ? (
            <div className="clean-result">
              <div className="clean-result-head">
                <div>
                  <strong>{selected.mode_title}</strong>
                  <p className="field-hint">
                    {selected.format.toUpperCase()} · {selected.frames} frame
                    {selected.frames === 1 ? '' : 's'} · {Math.max(1, Math.round(selected.bytes / 1024))} KB
                  </p>
                </div>
                <span className="imagine-badge">{selected.label}</span>
              </div>
              <div className="sculpt-preview">
                {selected.format === 'gif' ? (
                  <img
                    src={selected.download_url}
                    alt={`2.5D turntable preview: ${selected.mode_title}`}
                  />
                ) : (
                  <img
                    src={selected.original_url}
                    alt={`Source photo for ${selected.filename}`}
                  />
                )}
              </div>
              <p className="creator-note">{selected.note}</p>
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => void handleDownload()}
                >
                  Download {selected.format.toUpperCase()}
                </button>
                <a
                  className="text-button"
                  href={selected.original_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Original photo
                </a>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => void handleDelete(selected.id)}
                >
                  Remove
                </button>
              </div>
            </div>
          ) : (
            <p className="field-hint">
              Upload a photo and your turntable preview or GLB model will appear here.
            </p>
          )}
        </section>
      </div>

      {models.length > 0 && (
        <section className="library-strip" aria-label="Sculpt history">
          <p className="eyebrow">Recent previews</p>
          <ul className="imagine-history">
            {models.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`imagine-history-item ${item.id === selectedId ? 'is-active' : ''}`.trim()}
                  onClick={() => setSelectedId(item.id)}
                >
                  <span>
                    <strong>{item.mode_title}</strong>
                    <small>
                      {item.format.toUpperCase()} · {item.generator === 'worker-model' ? 'Local worker' : 'Local demo'}
                    </small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
