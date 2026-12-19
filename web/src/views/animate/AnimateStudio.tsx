import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  animateCatalog,
  animateVideoBlob,
  animateVideos,
  createAnimateVideo,
  deleteAnimateVideo,
  type AnimateAspect,
  type AnimateCatalog,
  type AnimateMotion,
  type AnimateVideo,
} from '../../api/animate';
import { usePersonasOptional } from '../../state/PersonasProvider';
import { Icon } from '../../ui/Icon';
import { triggerBlobDownload } from '../studios/utils';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

const FALLBACK_MOTIONS: AnimateMotion[] = [
  {
    id: 'alive',
    title: 'Alive',
    description: 'Gentle breathing and a soft sway — a living portrait loop.',
  },
  { id: 'nod', title: 'Nod', description: 'A warm greeting nod.' },
  { id: 'smile', title: 'Smile', description: 'A bright smile with a slight head tilt.' },
  { id: 'turn', title: 'Look around', description: 'A slow look left and right.' },
  { id: 'zoom', title: 'Cinematic push-in', description: 'A slow cinematic push-in on the face.' },
];

const FALLBACK_ASPECTS: AnimateAspect[] = [
  { id: '1:1', width: 512, height: 512 },
  { id: '4:5', width: 512, height: 640 },
  { id: '16:9', width: 640, height: 360 },
  { id: '9:16', width: 360, height: 640 },
];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function AnimateStudio() {
  const personaState = usePersonasOptional();
  const personas = personaState?.personas ?? [];
  const activePersonaId = personaState?.activePersonaId ?? null;

  const [catalog, setCatalog] = useState<AnimateCatalog | null>(null);
  const [videos, setVideos] = useState<AnimateVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [motion, setMotion] = useState('alive');
  const [aspect, setAspect] = useState('1:1');
  const [referencePersonaId, setReferencePersonaId] = useState('');
  const [referenceFile, setReferenceFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const personaInitializedRef = useRef(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([animateCatalog(), animateVideos()])
      .then(([catalogData, videoData]) => {
        if (cancelled) return;
        setCatalog(catalogData);
        setMotion((current) =>
          catalogData.motions.some((item) => item.id === current)
            ? current
            : (catalogData.motions[0]?.id ?? current),
        );
        setAspect((current) =>
          catalogData.aspects.some((item) => item.id === current)
            ? current
            : (catalogData.aspects[0]?.id ?? current),
        );
        setVideos(videoData.videos);
        setSelectedId((current) => current ?? videoData.videos[0]?.id ?? null);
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

  const photoPersonas = useMemo(
    () => personas.filter((persona) => Boolean(persona.photo_url)),
    [personas],
  );

  useEffect(() => {
    if (personaInitializedRef.current || photoPersonas.length === 0) return;
    const preferred =
      photoPersonas.find((persona) => persona.id === activePersonaId) ?? photoPersonas[0];
    personaInitializedRef.current = true;
    setReferencePersonaId(preferred.id);
  }, [activePersonaId, photoPersonas]);

  useEffect(() => {
    setActionError(null);
    setStatusMessage(null);
  }, [selectedId]);

  const selected = useMemo(
    () => videos.find((video) => video.id === selectedId) ?? null,
    [videos, selectedId],
  );

  const motions = catalog?.motions?.length ? catalog.motions : FALLBACK_MOTIONS;
  const aspects = catalog?.aspects?.length ? catalog.aspects : FALLBACK_ASPECTS;
  const motionDescription = motions.find((item) => item.id === motion)?.description ?? '';
  const hasSource = Boolean(referenceFile || referencePersonaId);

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
    if (file.size > MAX_PHOTO_BYTES) {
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

  async function handleAnimate(event: React.FormEvent) {
    event.preventDefault();
    if (creating || !hasSource) return;
    setCreating(true);
    setError(null);
    setActionError(null);
    setStatusMessage(null);
    try {
      const video = await createAnimateVideo({
        motion,
        aspect,
        personaId: referenceFile ? undefined : referencePersonaId || undefined,
        reference: referenceFile,
      });
      setVideos((previous) => [video, ...previous]);
      setSelectedId(video.id);
      clearReference();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(videoId: string) {
    setError(null);
    setActionError(null);
    setStatusMessage(null);
    try {
      await deleteAnimateVideo(videoId);
      const remaining = videos.filter((video) => video.id !== videoId);
      setVideos(remaining);
      if (selectedId === videoId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleDownload() {
    if (!selected) return;
    setActionError(null);
    setStatusMessage(null);
    try {
      const blob = await animateVideoBlob(selected.id);
      const extension = selected.format === 'gif' ? 'gif' : 'mp4';
      triggerBlobDownload(blob, `avatar-animate-${selected.id}.${extension}`);
      setStatusMessage('Animation downloaded.');
    } catch (caught) {
      setActionError(errorMessage(caught));
    }
  }

  return (
    <div className="creator-studio animate-studio">
      <header className="studios-view-head">
        <p className="eyebrow">Animate · Avatar Apps</p>
        <h1>Bring your photo to life.</h1>
        <p className="studios-shelf-sub">
          Pick a motion, choose a photo and get a short silent clip — a breathing portrait loop, a
          nod, a smile or a slow push-in. Everything is animated on this machine with the optional
          local video worker or the built-in local renderer.
        </p>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="field-hint">Opening Animate…</p>}

      <div className="creator-grid imagine-grid">
        <section className="creator-card" aria-label="Animate form">
          <p className="eyebrow">Step 1</p>
          <h2>Choose a photo and motion</h2>
          <form className="creator-form" onSubmit={(event) => void handleAnimate(event)}>
            <label className="field">
              <span className="field-label">Motion</span>
              <select value={motion} onChange={(event) => setMotion(event.target.value)}>
                {motions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
            {motionDescription && <p className="field-hint">{motionDescription}</p>}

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

            {photoPersonas.length > 0 && (
              <label className="field">
                <span className="field-label">Choose a persona photo</span>
                <select
                  value={referenceFile ? '' : referencePersonaId}
                  disabled={Boolean(referenceFile)}
                  onChange={(event) => setReferencePersonaId(event.target.value)}
                >
                  <option value="">Upload my own photo below</option>
                  {photoPersonas.map((persona) => (
                    <option key={persona.id} value={persona.id}>
                      {persona.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="field">
              <label className="field-label" htmlFor="animate-reference">
                Or upload a photo to animate
              </label>
              <input
                id="animate-reference"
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
                'Animate runs only on this machine with a local video model or the built-in local renderer. No cloud video service is called.'}
            </p>

            <div className="creator-actions">
              <button type="submit" className="primary-button" disabled={creating || !hasSource}>
                {creating ? 'Animating locally…' : 'Animate photo'}
              </button>
              <Link className="text-button" to="/personas/new">
                Open the Casting Room
              </Link>
            </div>
            {!hasSource && (
              <p className="field-hint">Choose a persona photo or upload a photo to animate.</p>
            )}
          </form>
        </section>

        <section
          className="creator-card creator-result animate-result-card"
          aria-label="Animate result"
        >
          <div className="creator-result-head">
            <div>
              <p className="eyebrow">Step 2</p>
              <h2>Your animation</h2>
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
              <figure className="animate-preview">
                {selected.format === 'gif' ? (
                  <img
                    className="animate-preview-media"
                    src={selected.video_url}
                    alt={`AI-generated animation: ${selected.motion_title}`}
                  />
                ) : (
                  <video
                    className="animate-preview-media"
                    src={selected.video_url}
                    controls
                    loop
                    muted
                    playsInline
                    aria-label={`AI-generated animation: ${selected.motion_title}`}
                  />
                )}
              </figure>
              <div className="imagine-badges">
                <span className="imagine-badge">{selected.motion_title}</span>
                <span className="imagine-badge">{selected.aspect}</span>
                <span className="imagine-badge">
                  {selected.generator === 'worker-model'
                    ? 'Local video model'
                    : 'Local demo motion'}
                </span>
              </div>
              <p className="creator-note">{selected.note}</p>
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => void handleDownload()}
                >
                  {selected.format === 'gif' ? 'Download GIF' : 'Download video'}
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
              <Icon name="film" size={30} />
              <p>No animation yet. Choose a motion and a photo, then press Animate photo.</p>
            </div>
          )}
        </section>
      </div>

      {videos.length > 0 && (
        <section className="creator-card animate-gallery-card" aria-label="Animate gallery">
          <div className="creator-result-head">
            <div>
              <p className="eyebrow">Gallery</p>
              <h2>Animated on this machine</h2>
            </div>
            <span className="field-hint">{videos.length} saved</span>
          </div>
          <div className="animate-gallery">
            {videos.map((video) => (
              <button
                key={video.id}
                type="button"
                className={`animate-thumb ${video.id === selectedId ? 'is-active' : ''}`.trim()}
                onClick={() => setSelectedId(video.id)}
                aria-label={`Open animation: ${video.motion_title} ${video.aspect}`}
                aria-pressed={video.id === selectedId}
              >
                {video.format === 'gif' ? (
                  <img src={video.video_url} alt="" />
                ) : (
                  <video src={video.video_url} muted loop playsInline preload="metadata" />
                )}
                <span>
                  {video.motion_title} · {video.aspect}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
