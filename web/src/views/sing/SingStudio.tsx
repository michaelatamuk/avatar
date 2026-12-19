import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  createSingClip,
  createSingSong,
  deleteSingSong,
  singCatalog,
  singSongBlob,
  singSongs,
  type SingCatalog,
  type SingSong,
  type SingStyle,
  type SingVoice,
} from '../../api/sing';
import { usePersonasOptional } from '../../state/PersonasProvider';
import { Icon } from '../../ui/Icon';
import { triggerBlobDownload } from '../studios/utils';

const FALLBACK_STYLES: SingStyle[] = [
  { id: 'pop', title: 'Pop', description: 'Bright, upbeat pop melody.' },
  { id: 'ballad', title: 'Ballad', description: 'Slow, emotional piano ballad.' },
  { id: 'anthem', title: 'Anthem', description: 'Big, uplifting stadium anthem.' },
  { id: 'lullaby', title: 'Lullaby', description: 'Gentle bedtime lullaby.' },
  { id: 'folk', title: 'Folk', description: 'Warm acoustic folk tune.' },
  { id: 'synthwave', title: 'Synthwave', description: 'Neon retro-future synthwave.' },
];

const FALLBACK_VOICES: SingVoice[] = [
  { id: 'any', title: 'Any voice' },
  { id: 'female', title: 'Female vocals' },
  { id: 'male', title: 'Male vocals' },
];

const SAMPLE_LYRICS =
  'Rooftop lights are calling,\nCity hums a tune,\nWe will keep on singing,\nUnderneath the moon.';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function SingStudio() {
  const personaState = usePersonasOptional();
  const personas = personaState?.personas ?? [];
  const photoPersonas = useMemo(
    () => personas.filter((persona) => Boolean(persona.photo_url)),
    [personas],
  );

  const [catalog, setCatalog] = useState<SingCatalog | null>(null);
  const [songs, setSongs] = useState<SingSong[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [style, setStyle] = useState('pop');
  const [voice, setVoice] = useState('any');
  const [lyrics, setLyrics] = useState('');
  const [creating, setCreating] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [targetPersonaId, setTargetPersonaId] = useState('');
  const [generatingClip, setGeneratingClip] = useState(false);
  const [clip, setClip] = useState<{ url: string; blob: Blob } | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([singCatalog(), singSongs()])
      .then(([catalogData, songData]) => {
        if (cancelled) return;
        setCatalog(catalogData);
        setStyle((current) =>
          catalogData.styles.some((item) => item.id === current)
            ? current
            : (catalogData.styles[0]?.id ?? current),
        );
        setVoice((current) =>
          catalogData.voices.some((item) => item.id === current)
            ? current
            : (catalogData.voices[0]?.id ?? current),
        );
        setSongs(songData.songs);
        setSelectedId((current) => current ?? songData.songs[0]?.id ?? null);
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
    if (targetPersonaId || photoPersonas.length === 0) return;
    setTargetPersonaId(photoPersonas[0].id);
  }, [photoPersonas, targetPersonaId]);

  const selected = useMemo(
    () => songs.find((song) => song.id === selectedId) ?? null,
    [songs, selectedId],
  );

  useEffect(() => {
    setActionError(null);
    setStatusMessage(null);
    setClip((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return null;
    });
  }, [selected?.id]);

  const styles = catalog?.styles?.length ? catalog.styles : FALLBACK_STYLES;
  const voices = catalog?.voices?.length ? catalog.voices : FALLBACK_VOICES;
  const styleDescription = styles.find((item) => item.id === style)?.description ?? '';

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    const cleaned = lyrics.trim();
    if (creating || !cleaned) return;
    setCreating(true);
    setError(null);
    setActionError(null);
    setStatusMessage(null);
    try {
      const song = await createSingSong({
        title: title.trim(),
        style,
        voice,
        lyrics: cleaned,
      });
      setSongs((previous) => [song, ...previous]);
      setSelectedId(song.id);
      setTitle('');
      setLyrics('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(songId: string) {
    setError(null);
    setActionError(null);
    setStatusMessage(null);
    try {
      await deleteSingSong(songId);
      const remaining = songs.filter((song) => song.id !== songId);
      setSongs(remaining);
      if (selectedId === songId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleDownload() {
    if (!selected) return;
    setActionError(null);
    setStatusMessage(null);
    try {
      const blob = await singSongBlob(selected.id);
      triggerBlobDownload(blob, `avatar-sing-${selected.id}.wav`);
      setStatusMessage('Song downloaded.');
    } catch (caught) {
      setActionError(errorMessage(caught));
    }
  }

  async function handleClip() {
    if (!selected || generatingClip) return;
    const chosen =
      photoPersonas.find((persona) => persona.id === targetPersonaId) ?? photoPersonas[0];
    if (!chosen) {
      setActionError('Add a photo to a persona in the Casting Room to make a lip-sync clip.');
      return;
    }
    setGeneratingClip(true);
    setActionError(null);
    setStatusMessage(null);
    try {
      const blob = await createSingClip(selected.id, chosen.id);
      const url = URL.createObjectURL(blob);
      setClip({ url, blob });
      setStatusMessage(`Lip-sync clip ready with ${chosen.name}.`);
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setGeneratingClip(false);
    }
  }

  function handleDownloadClip() {
    if (!selected || !clip) return;
    triggerBlobDownload(clip.blob, `avatar-sing-clip-${selected.id}.mp4`);
    setStatusMessage('Clip downloaded.');
  }

  return (
    <div className="creator-studio sing-studio">
      <header className="studios-view-head">
        <p className="eyebrow">Sing · Avatar Apps</p>
        <h1>Give your persona a song.</h1>
        <p className="studios-shelf-sub">
          Write a few lines, pick a style and vocals, and let a local music model sing it. Listen
          here, download the track, or turn it into a lip-synced clip with a persona. Everything is
          made on this machine.
        </p>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="field-hint">Opening Sing…</p>}

      <div className="creator-grid imagine-grid">
        <section className="creator-card" aria-label="Sing form">
          <p className="eyebrow">Step 1</p>
          <h2>Write a song</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Song title (optional)</span>
              <input
                type="text"
                value={title}
                maxLength={120}
                placeholder="e.g. Rooftop lights"
                onChange={(event) => setTitle(event.target.value)}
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
                <span className="field-label">Vocals</span>
                <select value={voice} onChange={(event) => setVoice(event.target.value)}>
                  {voices.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {styleDescription && <p className="field-hint">{styleDescription}</p>}

            <label className="field">
              <span className="field-label">Lyrics</span>
              <textarea
                rows={6}
                value={lyrics}
                maxLength={1200}
                placeholder="Write a few lines to sing…"
                onChange={(event) => setLyrics(event.target.value)}
                required
              />
            </label>
            <div className="look-chips" role="group" aria-label="Lyrics help">
              <button
                type="button"
                className="look-chip"
                onClick={() => setLyrics(SAMPLE_LYRICS)}
              >
                Try sample lyrics
              </button>
            </div>

            <p className="creator-note">
              {catalog?.note ??
                'Sing runs only on this machine with a local music model or the built-in local synth melody. No cloud music service is called.'}
            </p>

            <div className="creator-actions">
              <button type="submit" className="primary-button" disabled={creating || !lyrics.trim()}>
                {creating ? 'Composing locally…' : 'Sing song'}
              </button>
              <Link className="text-button" to="/personas/new">
                Open the Casting Room
              </Link>
            </div>
          </form>
        </section>

        <section className="creator-card creator-result sing-result-card" aria-label="Sing result">
          <div className="creator-result-head">
            <div>
              <p className="eyebrow">Step 2</p>
              <h2>Your song</h2>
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
              <h3 className="sing-title">{selected.title}</h3>
              <div className="imagine-badges">
                <span className="imagine-badge">{selected.style_title}</span>
                <span className="imagine-badge">{selected.voice_title}</span>
                <span className="imagine-badge">{Math.round(selected.seconds)}s</span>
                <span className="imagine-badge">
                  {selected.generator === 'worker-model'
                    ? 'Local music model'
                    : 'Local demo melody'}
                </span>
              </div>
              <audio
                className="look-audio"
                controls
                src={selected.audio_url}
                aria-label={`AI-generated song: ${selected.title}`}
              />
              <div className="sing-lyrics">
                <span className="field-label">Lyrics</span>
                <p>{selected.lyrics}</p>
              </div>
              <p className="creator-note">{selected.note}</p>
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => void handleDownload()}
                >
                  Download WAV
                </button>
                <button
                  type="button"
                  className="ui-button"
                  onClick={() => void handleDelete(selected.id)}
                >
                  Delete
                </button>
              </div>

              {photoPersonas.length > 0 ? (
                <div className="imagine-persona-row">
                  <label className="field">
                    <span className="field-label">Lip-sync persona</span>
                    <select
                      value={targetPersonaId}
                      onChange={(event) => setTargetPersonaId(event.target.value)}
                    >
                      {photoPersonas.map((persona) => (
                        <option key={persona.id} value={persona.id}>
                          {persona.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="ui-button"
                    disabled={generatingClip}
                    onClick={() => void handleClip()}
                  >
                    {generatingClip ? 'Rendering clip…' : 'Make a lip-sync clip'}
                  </button>
                </div>
              ) : (
                <p className="field-hint">
                  Add a photo to a persona in the Casting Room to make a lip-sync clip.
                </p>
              )}

              {clip && (
                <div className="sing-clip">
                  <video
                    className="sing-clip-video"
                    src={clip.url}
                    controls
                    loop
                    playsInline
                    aria-label={`AI-generated lip-sync clip: ${selected.title}`}
                  />
                  <div className="creator-actions">
                    <button type="button" className="ui-button" onClick={handleDownloadClip}>
                      Download clip
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="imagine-empty">
              <Icon name="music" size={30} />
              <p>No song yet. Write a few lines and press Sing song.</p>
            </div>
          )}
        </section>
      </div>

      {songs.length > 0 && (
        <section className="creator-card sing-gallery-card" aria-label="Sing gallery">
          <div className="creator-result-head">
            <div>
              <p className="eyebrow">Gallery</p>
              <h2>Sung on this machine</h2>
            </div>
            <span className="field-hint">{songs.length} saved</span>
          </div>
          <div className="sing-gallery">
            {songs.map((song) => (
              <button
                key={song.id}
                type="button"
                className={`sing-thumb ${song.id === selectedId ? 'is-active' : ''}`.trim()}
                onClick={() => setSelectedId(song.id)}
                aria-label={`Open song: ${song.title}`}
                aria-pressed={song.id === selectedId}
              >
                <span className="sing-thumb-icon" aria-hidden="true">
                  <Icon name="music" size={20} />
                </span>
                <span className="sing-thumb-copy">
                  <strong>{song.title}</strong>
                  <small>
                    {song.style_title} · {Math.round(song.seconds)}s
                  </small>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
