import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  createKaraokeProject,
  deleteKaraokeProject,
  generateKaraokeCover,
  generateKaraokeLipsync,
  karaokeInfo,
  karaokeProjects,
  updateKaraokeProject,
  type KaraokeInfo,
  type KaraokeProject,
} from '../../api/karaoke';
import { singSongs, type SingSong } from '../../api/sing';
import { usePersonasOptional } from '../../state/PersonasProvider';
import type { Persona } from '../../types';

const NO_PERSONAS: Persona[] = [];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function formatLrcTimestamp(seconds: number): string {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  return `${String(minutes).padStart(2, '0')}:${rest.toFixed(2).padStart(5, '0')}`;
}

export function KaraokeStudio() {
  const personas = usePersonasOptional()?.personas ?? NO_PERSONAS;
  const [projects, setProjects] = useState<KaraokeProject[]>([]);
  const [songs, setSongs] = useState<SingSong[]>([]);
  const [info, setInfo] = useState<KaraokeInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [songId, setSongId] = useState('');
  const [audio, setAudio] = useState<File | null>(null);
  const [lyrics, setLyrics] = useState('');
  const [consent, setConsent] = useState(false);
  const [creating, setCreating] = useState(false);
  const [track, setTrack] = useState<'original' | 'instrumental'>('original');
  const [currentTime, setCurrentTime] = useState(0);
  const [savingConsent, setSavingConsent] = useState(false);
  const [editLyrics, setEditLyrics] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [savingLyrics, setSavingLyrics] = useState(false);
  const [syncingLineId, setSyncingLineId] = useState<string | null>(null);
  const [shifting, setShifting] = useState(false);
  const [copyingLrc, setCopyingLrc] = useState(false);
  const [copiedLrc, setCopiedLrc] = useState(false);
  const [generatingCover, setGeneratingCover] = useState(false);
  const [lipSyncPersonaId, setLipSyncPersonaId] = useState('');
  const [generatingLipSync, setGeneratingLipSync] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      karaokeProjects(),
      singSongs().catch(() => ({ songs: [] as SingSong[] })),
      karaokeInfo().catch(() => null),
    ])
      .then(([projectData, songData, infoData]) => {
        if (cancelled) return;
        setProjects(projectData.projects);
        setSelectedId((current) => current ?? projectData.projects[0]?.id ?? null);
        setSongs(songData.songs);
        setInfo(infoData);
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
    () => projects.find((project) => project.id === selectedId) ?? null,
    [projects, selectedId],
  );

  useEffect(() => {
    setLipSyncPersonaId((current) => {
      if (current && personas.some((persona) => persona.id === current)) return current;
      if (
        selected?.clip_persona_id &&
        personas.some((persona) => persona.id === selected.clip_persona_id)
      ) {
        return selected.clip_persona_id;
      }
      return personas[0]?.id ?? '';
    });
  }, [selected?.id, selected?.clip_persona_id, personas]);

  function replaceProject(updated: KaraokeProject) {
    setProjects((previous) =>
      previous.map((project) => (project.id === updated.id ? updated : project)),
    );
  }

  async function handleGenerateLipSync() {
    if (!selected || generatingLipSync) return;
    if (!lipSyncPersonaId) {
      setError('Choose a persona before making a lip-sync clip.');
      return;
    }
    setGeneratingLipSync(true);
    setError(null);
    try {
      replaceProject(await generateKaraokeLipsync(selected.id, lipSyncPersonaId));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setGeneratingLipSync(false);
    }
  }

  async function handleGenerateCover() {
    if (!selected || generatingCover) return;
    if (!selected.consent_confirmed) {
      setError('Record consent before generating an AI cover vocal.');
      return;
    }
    setGeneratingCover(true);
    setError(null);
    try {
      replaceProject(await generateKaraokeCover(selected.id));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setGeneratingCover(false);
    }
  }

  async function handleCopyLrc() {
    if (!selected || copyingLrc) return;
    setCopyingLrc(true);
    setError(null);
    try {
      const response = await fetch(selected.lrc_url);
      if (!response.ok) {
        throw new Error(`Could not read the LRC file (${response.status}).`);
      }
      const text = await response.text();
      if (!text.trim()) {
        setError('There are no lyric lines to copy yet.');
        return;
      }
      await navigator.clipboard.writeText(text);
      setCopiedLrc(true);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCopyingLrc(false);
    }
  }

  useEffect(() => {
    setCurrentTime(0);
    setTrack('original');
    setEditLyrics(selected?.lyrics_raw ?? '');
    setEditTitle(selected?.title ?? '');
    setCopiedLrc(false);
  }, [selected?.id, selected?.lyrics_raw, selected?.title]);

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim() || creating) return;
    if (!songId && !audio) {
      setError('Choose a Sing song or upload an audio file.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const project = await createKaraokeProject({
        title: title.trim(),
        lyrics,
        consentConfirmed: consent,
        songId,
        audio,
      });
      setProjects((previous) => [project, ...previous]);
      setSelectedId(project.id);
      setTitle('');
      setSongId('');
      setAudio(null);
      setLyrics('');
      setConsent(false);
      if (fileRef.current) fileRef.current.value = '';
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  function handleLyricsFile(file: File | null) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setLyrics(String(reader.result ?? ''));
    reader.onerror = () => setError('Could not read that lyrics file.');
    reader.readAsText(file);
  }

  async function handleDelete(projectId: string) {
    setError(null);
    try {
      await deleteKaraokeProject(projectId);
      const remaining = projects.filter((project) => project.id !== projectId);
      setProjects(remaining);
      if (selectedId === projectId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function toggleConsent() {
    if (!selected || savingConsent) return;
    setSavingConsent(true);
    setError(null);
    try {
      replaceProject(
        await updateKaraokeProject(selected.id, {
          consentConfirmed: !selected.consent_confirmed,
        }),
      );
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingConsent(false);
    }
  }

  async function handleSyncLine(line: { id: string; start_seconds: number; text: string }) {
    if (!selected || syncingLineId) return;
    const audio = audioRef.current;
    const seconds = Math.max(0, Number(audio?.currentTime ?? currentTime) || 0);
    const rounded = Math.round(seconds * 100) / 100;
    const nextLines = selected.lines
      .map((item) => (item.id === line.id ? { ...item, start_seconds: rounded } : item))
      .sort((a, b) => a.start_seconds - b.start_seconds);
    const lrc = nextLines
      .map((item) => `[${formatLrcTimestamp(item.start_seconds)}]${item.text}`)
      .join('\n');
    setSyncingLineId(line.id);
    setError(null);
    try {
      const updated = await updateKaraokeProject(selected.id, { lyrics: lrc });
      replaceProject(updated);
      setEditLyrics(updated.lyrics_raw ?? '');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSyncingLineId(null);
    }
  }

  async function handleShiftLyrics(delta: number) {
    if (!selected || shifting) return;
    const nextLines = selected.lines
      .map((item) => ({
        ...item,
        start_seconds: Math.max(0, Math.round((item.start_seconds + delta) * 100) / 100),
      }))
      .sort((a, b) => a.start_seconds - b.start_seconds);
    const lrc = nextLines
      .map((item) => `[${formatLrcTimestamp(item.start_seconds)}]${item.text}`)
      .join('\n');
    setShifting(true);
    setError(null);
    try {
      const updated = await updateKaraokeProject(selected.id, { lyrics: lrc });
      replaceProject(updated);
      setEditLyrics(updated.lyrics_raw ?? '');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setShifting(false);
    }
  }

  async function handleSaveLyrics() {
    if (!selected || savingLyrics) return;
    const title = editTitle.trim() || selected.title;
    const titleChanged = title !== selected.title;
    const lyricsChanged = editLyrics.trim() !== (selected.lyrics_raw ?? '').trim();
    if (!titleChanged && !lyricsChanged) return;
    setSavingLyrics(true);
    setError(null);
    try {
      const updated = await updateKaraokeProject(selected.id, { title, lyrics: editLyrics });
      replaceProject(updated);
      setEditLyrics(updated.lyrics_raw ?? '');
      setEditTitle(updated.title);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingLyrics(false);
    }
  }

  function seekToLine(seconds: number) {
    const audio = audioRef.current;
    setCurrentTime(seconds);
    if (!audio) return;
    try {
      audio.currentTime = seconds;
      const promise = audio.play();
      if (promise && typeof promise.catch === 'function') void promise.catch(() => undefined);
    } catch {
      // Playback may be blocked in tests or by browser autoplay rules.
    }
  }

  const activeIndex = selected
    ? selected.lines.reduce(
        (found, line, index) =>
          currentTime + 0.15 >= line.start_seconds ? index : found,
        -1,
      )
    : -1;
  const trackUrl = selected
    ? track === 'instrumental' && selected.instrumental_ready
      ? selected.instrumental_url
      : selected.audio_url
    : '';

  return (
    <div className="studio-page mv-studio">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Karaoke / Cover Studio</p>
          <h1>Sing along with synced lyrics</h1>
          <p className="studio-lede">
            Bring a Sing song or an audio track, paste LRC or plain lyrics, play the song with
            timed lyrics and export LRC/SRT. Basic stereo instrumental comes from Clean; AI cover
            voice conversion needs a local worker plus consent and is not applied yet.
          </p>
        </div>
        <Link className="text-button" to="/studios">
          All studios
        </Link>
      </div>

      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="field-hint">Opening Karaoke Studio…</p>}

      <div className="creator-grid mv-grid">
        <section className="creator-card" aria-label="New karaoke project">
          <p className="eyebrow">Step 1</p>
          <h2>Add a song and lyrics</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Project title</span>
              <input
                type="text"
                value={title}
                maxLength={120}
                placeholder="e.g. Lantern Song"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Song from Sing (optional)</span>
              <select value={songId} onChange={(event) => setSongId(event.target.value)}>
                <option value="">No Sing song</option>
                {songs.map((song) => (
                  <option key={song.id} value={song.id}>
                    {song.title} · {song.style_title}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Or upload audio (WAV, MP3, M4A, OGG, FLAC, WebM)</span>
              <input
                ref={fileRef}
                type="file"
                accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac,.webm"
                onChange={(event) => setAudio(event.target.files?.[0] ?? null)}
              />
              <span className="field-hint">
                Stereo 16-bit WAV can also get a basic center-channel instrumental track.
              </span>
            </label>
            <label className="field">
              <span className="field-label">Load lyrics from LRC, SRT or text file (optional)</span>
              <input
                type="file"
                accept=".lrc,.srt,.txt,text/plain"
                onChange={(event) => handleLyricsFile(event.target.files?.[0] ?? null)}
              />
            </label>
            <label className="field">
              <span className="field-label">Lyrics (LRC [mm:ss.xx] lines or plain text)</span>
              <textarea
                rows={5}
                value={lyrics}
                maxLength={8000}
                placeholder={'[00:05.00]First line\n[00:12.50]Second line'}
                onChange={(event) => setLyrics(event.target.value)}
              />
            </label>
            <label className="field-hint">
              <input
                type="checkbox"
                checked={consent}
                onChange={(event) => setConsent(event.target.checked)}
              />{' '}
              I confirm I have the right to use this recording and consent to a future local cover
              conversion of my own voice.
            </label>
            <div className="creator-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={creating || !title.trim()}
              >
                {creating ? 'Preparing locally…' : 'Create karaoke project'}
              </button>
            </div>
          </form>
        </section>

        <section className="creator-card" aria-label="Karaoke projects">
          <p className="eyebrow">Projects</p>
          <h2>Your karaoke shelf</h2>
          {projects.length === 0 && !loading ? (
            <p className="field-hint">No karaoke projects yet.</p>
          ) : (
            <ul className="mv-project-list">
              {projects.map((project) => (
                <li key={project.id}>
                  <button
                    type="button"
                    className={`mv-project-item ${project.id === selectedId ? 'is-active' : ''}`.trim()}
                    onClick={() => setSelectedId(project.id)}
                  >
                    <strong>{project.title}</strong>
                    <span>
                      {project.lines.length} line{project.lines.length === 1 ? '' : 's'} ·{' '}
                      {project.synced ? 'LRC timing' : 'plain lyrics'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selected && (
            <button
              type="button"
              className="text-button mv-delete-project"
              onClick={() => void handleDelete(selected.id)}
            >
              Delete this project
            </button>
          )}
        </section>
      </div>

      {selected && (
        <section className="mv-board" aria-label="Karaoke player">
          <div className="mv-board-head">
            <div>
              <p className="eyebrow">Step 2 · Sing along</p>
              <h2>{selected.title}</h2>
              <p className="field-hint">
                {selected.label} · {selected.source_type === 'sing' ? 'Sing song' : 'Uploaded audio'}
              </p>
            </div>
            <div className="mv-board-actions">
              {selected.instrumental_ready && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() =>
                    setTrack((current) =>
                      current === 'original' ? 'instrumental' : 'original',
                    )
                  }
                >
                  {track === 'original' ? 'Switch to instrumental' : 'Switch to original'}
                </button>
              )}
              <a className="primary-button" href={selected.lrc_url} download>
                Download LRC
              </a>
              <button
                type="button"
                className="secondary-button"
                disabled={copyingLrc}
                onClick={() => void handleCopyLrc()}
              >
                {copiedLrc ? 'LRC copied' : 'Copy LRC'}
              </button>
              <a className="secondary-button" href={selected.srt_url} download>
                Download SRT
              </a>
              <a
                className="secondary-button"
                href={selected.lrc_url.replace('format=lrc', 'format=pdf')}
                download={`${selected.id}-lyrics.pdf`}
              >
                Download lyric sheet PDF
              </a>
              <a
                className="secondary-button"
                href={selected.lrc_url.replace('format=lrc', 'format=json')}
                download={`${selected.id}-karaoke.json`}
              >
                Download project JSON
              </a>
            </div>
          </div>
          <audio
            key={trackUrl}
            ref={audioRef}
            className="mv-song-audio"
            controls
            src={trackUrl}
            aria-label={`Karaoke audio: ${selected.title}`}
            onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
          />
          <p className="field-hint">
            {selected.instrumental_ready
              ? selected.instrumental_note
              : selected.instrumental_note}
          </p>
          <div className="clean-result" aria-label="Lip-sync video clip">
            <span className="field-label">Lip-sync video clip</span>
            {personas.length === 0 ? (
              <p className="field-hint">
                Create a persona first to make a lip-sync clip.
              </p>
            ) : (
              <label className="field" style={{ maxWidth: 320 }}>
                <span className="field-label">Lip-sync persona</span>
                <select
                  value={lipSyncPersonaId}
                  onChange={(event) => setLipSyncPersonaId(event.target.value)}
                >
                  {personas.map((persona) => (
                    <option key={persona.id} value={persona.id}>
                      {persona.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="creator-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={generatingLipSync || !lipSyncPersonaId}
                onClick={() => void handleGenerateLipSync()}
              >
                {generatingLipSync ? 'Rendering lip-sync…' : 'Make lip-sync clip'}
              </button>
            </div>
            {selected.clip_ready && selected.clip_url && (
              <>
                <video
                  controls
                  src={`${selected.clip_url}?t=${selected.clip_rendered_at ?? ''}`}
                  aria-label={`AI-generated lip-sync: ${selected.title}`}
                />
                <span className="field-label">
                  {selected.clip_label || 'AI-generated lip-sync'}
                </span>
                {selected.clip_note && <p className="field-hint">{selected.clip_note}</p>}
                <a
                  className="text-button"
                  href={selected.clip_url}
                  download={`${selected.id}-lipsync.mp4`}
                >
                  Download lip-sync clip
                </a>
              </>
            )}
          </div>
          {selected.lines.length === 0 ? (
            <p className="field-hint">Paste lyrics to see synced lines here.</p>
          ) : (
            <>
              <p className="field-hint">Click any lyric line to jump the audio there.</p>
              <div className="creator-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={shifting || syncingLineId !== null}
                  onClick={() => void handleShiftLyrics(-0.5)}
                >
                  Shift all -0.5s
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={shifting || syncingLineId !== null}
                  onClick={() => void handleShiftLyrics(0.5)}
                >
                  Shift all +0.5s
                </button>
              </div>
              <ol className="karaoke-lines">
                {selected.lines.map((line, index) => (
                  <li
                    key={line.id}
                    className={index === activeIndex ? 'is-active' : undefined}
                    data-start={line.start_seconds}
                  >
                    <button
                      type="button"
                      className="karaoke-line-button"
                      onClick={() => seekToLine(line.start_seconds)}
                    >
                      <span>{line.start_seconds.toFixed(1)}s</span>
                      <strong>{line.text}</strong>
                    </button>
                    <button
                      type="button"
                      className="text-button karaoke-sync-button"
                      disabled={syncingLineId !== null || shifting}
                      aria-label={`Sync line at ${line.start_seconds.toFixed(1)}s to current playback time`}
                      onClick={() => void handleSyncLine(line)}
                    >
                      {syncingLineId === line.id ? 'Syncing...' : 'Sync to current time'}
                    </button>
                  </li>
                ))}
              </ol>
            </>
          )}
          <div className="creator-form">
            <label className="field">
              <span className="field-label">Project title</span>
              <input
                value={editTitle}
                maxLength={120}
                onChange={(event) => setEditTitle(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Edit lyrics and timing (LRC or plain)</span>
              <textarea
                rows={5}
                value={editLyrics}
                placeholder={'[00:05.00]First line\n[00:12.50]Second line'}
                onChange={(event) => setEditLyrics(event.target.value)}
              />
            </label>
            <div className="creator-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={
                  savingLyrics ||
                  (!editTitle.trim() && editTitle !== selected.title) ||
                  (editLyrics.trim() === (selected.lyrics_raw ?? '').trim() &&
                    (editTitle.trim() || selected.title) === selected.title)
                }
                onClick={() => void handleSaveLyrics()}
              >
                {savingLyrics ? 'Saving...' : 'Save lyrics'}
              </button>
            </div>
          </div>
          <div className="creator-note">
            <p>{selected.conversion_note}</p>
            {selected.cover_ready && selected.cover_url && (
              <div className="clean-result">
                <span className="field-label">{selected.cover_label || 'AI cover'} (local worker)</span>
                <audio
                  controls
                  src={selected.cover_url}
                  aria-label={`AI cover: ${selected.title}`}
                />
                <p className="field-hint">{selected.cover_note}</p>
                <a
                  className="text-button"
                  href={selected.cover_url}
                  download={`${selected.id}-cover.wav`}
                >
                  Download AI cover WAV
                </a>
              </div>
            )}
            <div className="creator-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={
                  generatingCover || !selected.consent_confirmed || !info?.conversion_available
                }
                onClick={() => void handleGenerateCover()}
              >
                {generatingCover ? 'Generating AI cover…' : 'Generate AI cover vocal'}
              </button>
            </div>
            {!selected.consent_confirmed && (
              <p className="field-hint">
                Record consent before generating an AI cover vocal.
              </p>
            )}
            {!info?.conversion_available && (
              <p className="field-hint">
                AI cover needs the local voice-conversion worker (RVC / Seed-VC).
              </p>
            )}
            <button
              type="button"
              className="text-button"
              disabled={savingConsent}
              onClick={() => void toggleConsent()}
            >
              {selected.consent_confirmed ? 'Consent recorded — click to withdraw' : 'Record consent for future cover conversion'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
