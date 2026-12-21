import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  createImagineImage,
  deleteImagineImage,
  editImagineImage,
  enhanceImagineImage,
  imagineCatalog,
  imagineImageBlob,
  imagineImages,
  type ImagineAspect,
  type ImagineCatalog,
  type ImagineImage,
  type ImagineStyle,
} from '../../api/imagine';
import { usePersonasOptional } from '../../state/PersonasProvider';
import { Icon } from '../../ui/Icon';
import { triggerBlobDownload } from '../studios/utils';
import { DiagramPanel } from '../tools/DiagramPanel';
import { ErasePanel } from '../tools/ErasePanel';
import { SketchPanel } from '../tools/SketchPanel';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_REFERENCE_BYTES = 8 * 1024 * 1024;

const FALLBACK_STYLES: ImagineStyle[] = [
  { id: 'portrait', title: 'Portrait' },
  { id: 'poster', title: 'Poster' },
  { id: 'neon', title: 'Neon' },
  { id: 'watercolor', title: 'Watercolor' },
  { id: 'cinematic', title: 'Cinematic' },
];

const FALLBACK_ASPECTS: ImagineAspect[] = [
  { id: '1:1', width: 768, height: 768 },
  { id: '4:5', width: 768, height: 960 },
  { id: '16:9', width: 1024, height: 576 },
  { id: '9:16', width: 576, height: 1024 },
];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function ImagineStudio() {
  const personaState = usePersonasOptional();
  const personas = personaState?.personas ?? [];
  const uploadPersonaPhoto = personaState?.uploadPersonaPhoto;
  const activePersonaId = personaState?.activePersonaId ?? null;

  const [catalog, setCatalog] = useState<ImagineCatalog | null>(null);
  const [images, setImages] = useState<ImagineImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [mode, setMode] = useState<'create' | 'edit' | 'diagram' | 'sketch' | 'erase'>('create');
  const [editFile, setEditFile] = useState<File | null>(null);
  const [editInstruction, setEditInstruction] = useState('');
  const [editStrength, setEditStrength] = useState(0.6);
  const editInputRef = useRef<HTMLInputElement>(null);
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState('portrait');
  const [aspect, setAspect] = useState('1:1');
  const [referencePersonaId, setReferencePersonaId] = useState('');
  const [referenceFile, setReferenceFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [enhancingId, setEnhancingId] = useState<string | null>(null);
  const [targetPersonaId, setTargetPersonaId] = useState('');
  const [savingPersona, setSavingPersona] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([imagineCatalog(), imagineImages()])
      .then(([catalogData, imageData]) => {
        if (cancelled) return;
        setCatalog(catalogData);
        setStyle((current) =>
          catalogData.styles.some((item) => item.id === current)
            ? current
            : (catalogData.styles[0]?.id ?? current),
        );
        setAspect((current) =>
          catalogData.aspects.some((item) => item.id === current)
            ? current
            : (catalogData.aspects[0]?.id ?? current),
        );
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

  useEffect(() => {
    if (targetPersonaId || personas.length === 0) return;
    const preferred =
      personas.find((persona) => persona.id === activePersonaId) ?? personas[0];
    setTargetPersonaId(preferred.id);
  }, [activePersonaId, personas, targetPersonaId]);

  const selected = useMemo(
    () => images.find((image) => image.id === selectedId) ?? null,
    [images, selectedId],
  );

  const photoPersonas = useMemo(
    () => personas.filter((persona) => Boolean(persona.photo_url)),
    [personas],
  );

  const styles = catalog?.styles?.length ? catalog.styles : FALLBACK_STYLES;
  const aspects = catalog?.aspects?.length ? catalog.aspects : FALLBACK_ASPECTS;

  function chooseReference(file: File | null) {
    setError(null);
    if (!file) {
      setReferenceFile(null);
      return;
    }
    if (file.type && !PHOTO_TYPES.includes(file.type)) {
      setError('Choose a JPG, PNG or WebP photo.');
      setReferenceFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size > MAX_REFERENCE_BYTES) {
      setError('That photo is larger than 8 MB. Choose a smaller one.');
      setReferenceFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setReferenceFile(file);
  }

  function clearReference() {
    setReferenceFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleGenerate(event: React.FormEvent) {
    event.preventDefault();
    const cleaned = prompt.trim();
    if (!cleaned || creating) return;
    setCreating(true);
    setError(null);
    setActionError(null);
    setStatusMessage(null);
    try {
      const image = await createImagineImage({
        prompt: cleaned,
        style,
        aspect,
        personaId: referenceFile ? undefined : referencePersonaId || undefined,
        reference: referenceFile,
      });
      setImages((previous) => [image, ...previous]);
      setSelectedId(image.id);
      setPrompt('');
      clearReference();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  function chooseEditFile(file: File | null) {
    setError(null);
    if (!file) {
      setEditFile(null);
      return;
    }
    if (file.type && !PHOTO_TYPES.includes(file.type)) {
      setError('Choose a JPG, PNG or WebP photo.');
      setEditFile(null);
      if (editInputRef.current) editInputRef.current.value = '';
      return;
    }
    if (file.size > MAX_REFERENCE_BYTES) {
      setError('That photo is larger than 8 MB. Choose a smaller one.');
      setEditFile(null);
      if (editInputRef.current) editInputRef.current.value = '';
      return;
    }
    setEditFile(file);
  }

  function clearEditFile() {
    setEditFile(null);
    if (editInputRef.current) editInputRef.current.value = '';
  }

  async function handleEdit(event: React.FormEvent) {
    event.preventDefault();
    const cleaned = editInstruction.trim();
    if (!cleaned || !editFile || creating) return;
    setCreating(true);
    setError(null);
    setActionError(null);
    setStatusMessage(null);
    try {
      const image = await editImagineImage({
        image: editFile,
        instruction: cleaned,
        strength: editStrength,
      });
      setImages((previous) => [image, ...previous]);
      setSelectedId(image.id);
      setEditInstruction('');
      clearEditFile();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleEnhance(imageId: string) {
    if (enhancingId) return;
    setEnhancingId(imageId);
    setError(null);
    setActionError(null);
    setStatusMessage(null);
    try {
      const image = await enhanceImagineImage(imageId);
      setImages((previous) => [image, ...previous]);
      setSelectedId(image.id);
      setStatusMessage('Enhanced copy created.');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setEnhancingId(null);
    }
  }

  async function handleDelete(imageId: string) {
    setError(null);
    setActionError(null);
    setStatusMessage(null);
    try {
      await deleteImagineImage(imageId);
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
      const blob = await imagineImageBlob(selected.id);
      triggerBlobDownload(blob, `avatar-imagine-${selected.id}.png`);
      setStatusMessage('Image downloaded.');
    } catch (caught) {
      setActionError(errorMessage(caught));
    }
  }

  async function handleUseAsPersona() {
    if (!selected || !targetPersonaId || !uploadPersonaPhoto || savingPersona) return;
    setSavingPersona(true);
    setActionError(null);
    setStatusMessage(null);
    try {
      const blob = await imagineImageBlob(selected.id);
      const target = personas.find((persona) => persona.id === targetPersonaId);
      await uploadPersonaPhoto(targetPersonaId, blob, `imagine-${selected.id}.png`);
      setStatusMessage(`Saved as the photo for ${target?.name ?? 'your persona'}.`);
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setSavingPersona(false);
    }
  }

  return (
    <div className="creator-studio imagine-studio">
      <header className="studios-view-head">
        <p className="eyebrow">Imagine · Avatar Apps</p>
        <h1>Picture your character anywhere.</h1>
        <p className="studios-shelf-sub">
          Describe a scene, pick a style and let a local image model draw it — with your
          persona&apos;s photo as the reference when you want them in the picture. Everything is
          generated on this machine.
        </p>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="field-hint">Opening Imagine…</p>}

      <div className="mode-tabs" role="tablist" aria-label="Imagine mode">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'create'}
          className={`mode-tab ${mode === 'create' ? 'is-active' : ''}`.trim()}
          onClick={() => setMode('create')}
        >
          Create
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'edit'}
          className={`mode-tab ${mode === 'edit' ? 'is-active' : ''}`.trim()}
          onClick={() => setMode('edit')}
        >
          Edit
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'diagram'}
          className={`mode-tab ${mode === 'diagram' ? 'is-active' : ''}`.trim()}
          onClick={() => setMode('diagram')}
        >
          Diagram
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'sketch'}
          className={`mode-tab ${mode === 'sketch' ? 'is-active' : ''}`.trim()}
          onClick={() => setMode('sketch')}
        >
          Sketch
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'erase'}
          className={`mode-tab ${mode === 'erase' ? 'is-active' : ''}`.trim()}
          onClick={() => setMode('erase')}
        >
          Remove
        </button>
      </div>

      {mode === 'diagram' ? (
        <DiagramPanel />
      ) : mode === 'sketch' ? (
        <SketchPanel compact />
      ) : mode === 'erase' ? (
        <ErasePanel compact />
      ) : (
      <div className="creator-grid imagine-grid">
        <section className="creator-card" aria-label="Imagine form">
          <p className="eyebrow">Step 1</p>
          <h2>{mode === 'create' ? 'Describe a picture' : 'Edit a picture'}</h2>
          <form
            className="creator-form"
            onSubmit={(event) => void (mode === 'create' ? handleGenerate(event) : handleEdit(event))}
          >
            {mode === 'create' ? (
              <>
            <label className="field">
              <span className="field-label">What should the picture show?</span>
              <textarea
                rows={3}
                value={prompt}
                maxLength={800}
                placeholder="e.g. My persona on a neon city rooftop at night"
                onChange={(event) => setPrompt(event.target.value)}
                required
              />
            </label>

            <div className="creator-form-row">
              <label className="field">
                <span className="field-label">Style</span>
                <select value={style} onChange={(event) => setStyle(event.target.value)}>
                  {styles.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Aspect</span>
                <select value={aspect} onChange={(event) => setAspect(event.target.value)}>
                  {aspects.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.id} · {item.width}×{item.height}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {photoPersonas.length > 0 && (
              <label className="field">
                <span className="field-label">Use a persona photo as reference (optional)</span>
                <select
                  value={referenceFile ? '' : referencePersonaId}
                  disabled={Boolean(referenceFile)}
                  onChange={(event) => setReferencePersonaId(event.target.value)}
                >
                  <option value="">No reference — draw from the prompt</option>
                  {photoPersonas.map((persona) => (
                    <option key={persona.id} value={persona.id}>
                      {persona.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="field">
              <label className="field-label" htmlFor="imagine-reference">
                Or upload a reference photo (optional)
              </label>
              <input
                id="imagine-reference"
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => chooseReference(event.target.files?.[0] ?? null)}
              />
              {referenceFile && (
                <span className="field-hint">
                  {referenceFile.name}{' '}
                  <button type="button" className="text-button" onClick={clearReference}>
                    Remove
                  </button>
                </span>
              )}
            </div>

            <p className="creator-note">
              {catalog?.note ??
                'Imagine runs only on this machine with a local model or the built-in local renderer. No cloud image service is called.'}
            </p>

            <div className="creator-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={creating || !prompt.trim()}
              >
                {creating ? 'Drawing locally…' : 'Generate picture'}
              </button>
              <Link className="text-button" to="/personas/new">
                Open the Casting Room
              </Link>
            </div>
              </>
            ) : (
              <>
                <div className="field">
                  <label className="field-label" htmlFor="imagine-edit-source">
                    Source photo to edit
                  </label>
                  <input
                    id="imagine-edit-source"
                    ref={editInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(event) => chooseEditFile(event.target.files?.[0] ?? null)}
                  />
                  {editFile && (
                    <span className="field-hint">
                      {editFile.name}{' '}
                      <button type="button" className="text-button" onClick={clearEditFile}>
                        Remove
                      </button>
                    </span>
                  )}
                </div>

                <label className="field">
                  <span className="field-label">Edit instruction</span>
                  <textarea
                    rows={3}
                    value={editInstruction}
                    maxLength={800}
                    placeholder="e.g. Make the coat red and add a sunset sky"
                    onChange={(event) => setEditInstruction(event.target.value)}
                  />
                </label>

                <label className="field">
                  <span className="field-label">Edit strength</span>
                  <select
                    value={editStrength}
                    onChange={(event) => setEditStrength(Number(event.target.value))}
                  >
                    <option value={0.35}>Subtle</option>
                    <option value={0.6}>Balanced</option>
                    <option value={0.8}>Strong</option>
                  </select>
                </label>

                <p className="creator-note">
                  {catalog?.edit_note ??
                    (catalog?.edit_available
                      ? 'Image editing runs locally with the worker image model.'
                      : 'Image editing needs the local image worker on this machine; the built-in Pillow renderer cannot edit photos.')}
                </p>

                <div className="creator-actions">
                  <button
                    type="submit"
                    className="primary-button"
                    disabled={
                      creating || !catalog?.edit_available || !editFile || !editInstruction.trim()
                    }
                  >
                    {creating ? 'Editing locally…' : 'Edit picture'}
                  </button>
                  <Link className="text-button" to="/apps">
                    All apps
                  </Link>
                </div>
              </>
            )}
          </form>
        </section>

        <section
          className="creator-card creator-result imagine-result-card"
          aria-label="Imagine result"
        >
          <div className="creator-result-head">
            <div>
              <p className="eyebrow">Step 2</p>
              <h2>Your picture</h2>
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
              <figure className="imagine-preview">
                <img src={selected.image_url} alt={`AI-generated picture: ${selected.prompt}`} />
              </figure>
              <div className="imagine-badges">
                <span className="imagine-badge">{selected.style_title}</span>
                <span className="imagine-badge">{selected.aspect}</span>
                <span className="imagine-badge">
                  {selected.generator === 'worker-model'
                    ? 'Local image model'
                    : 'Local demo renderer'}
                </span>
                {selected.reference_used && (
                  <span className="imagine-badge">With reference photo</span>
                )}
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
                  disabled={enhancingId !== null}
                  onClick={() => void handleEnhance(selected.id)}
                >
                  {enhancingId === selected.id ? 'Upscaling…' : 'Upscale ×2'}
                </button>
                <button
                  type="button"
                  className="ui-button"
                  onClick={() => void handleDelete(selected.id)}
                >
                  Delete
                </button>
              </div>
              {personas.length > 0 && uploadPersonaPhoto && (
                <div className="imagine-persona-row">
                  <label className="field">
                    <span className="field-label">Use as persona photo for</span>
                    <select
                      value={targetPersonaId}
                      onChange={(event) => setTargetPersonaId(event.target.value)}
                    >
                      {personas.map((persona) => (
                        <option key={persona.id} value={persona.id}>
                          {persona.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="ui-button"
                    disabled={savingPersona || !targetPersonaId}
                    onClick={() => void handleUseAsPersona()}
                  >
                    {savingPersona ? 'Saving…' : 'Set as persona photo'}
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="imagine-empty">
              <Icon name="palette" size={30} />
              <p>No picture yet. Describe a scene and choose Generate picture.</p>
            </div>
          )}
        </section>
      </div>
      )}

      {(mode === 'create' || mode === 'edit') && images.length > 0 && (
        <section className="creator-card imagine-gallery-card" aria-label="Imagine gallery">
          <div className="creator-result-head">
            <div>
              <p className="eyebrow">Gallery</p>
              <h2>Made on this machine</h2>
            </div>
            <span className="field-hint">{images.length} saved</span>
          </div>
          <div className="imagine-gallery">
            {images.map((image) => (
              <div key={image.id} className="imagine-gallery-item">
                <button
                  type="button"
                  className={`imagine-thumb ${image.id === selectedId ? 'is-active' : ''}`.trim()}
                  onClick={() => setSelectedId(image.id)}
                  aria-label={`Open picture: ${image.prompt}`}
                  aria-pressed={image.id === selectedId}
                >
                  <img src={image.image_url} alt="" />
                  <span>
                    {image.style_title} · {image.prompt}
                  </span>
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={enhancingId !== null}
                  onClick={() => void handleEnhance(image.id)}
                >
                  {enhancingId === image.id ? 'Enhancing…' : 'Enhance'}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
