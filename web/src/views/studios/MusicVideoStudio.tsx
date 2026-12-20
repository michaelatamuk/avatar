import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addMusicVideoScene,
  createMusicVideoProject,
  deleteMusicVideoProject,
  deleteMusicVideoRender,
  deleteMusicVideoScene,
  generateMusicVideoSceneImage,
  musicVideoBundleUrl,
  musicVideoPresets,
  musicVideoProjects,
  musicVideoRenders,
  renderMusicVideoProject,
  renderMusicVideoProjectUnified,
  updateMusicVideoProject,
  updateMusicVideoScene,
  type MusicVideoPresets,
  type MusicVideoProject,
  type MusicVideoRender,
  type MusicVideoScene,
} from '../../api/musicVideo';
import { createSingClip, singSongs, type SingSong } from '../../api/sing';
import { soundClips, type SoundClip } from '../../api/sound';
import { usePersonasOptional } from '../../state/PersonasProvider';
import { MixMasterPanel } from '../tools/MixMasterPanel';
import { triggerBlobDownload } from './utils';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

const FALLBACK_STYLES = [
  { id: 'cinematic', title: 'Cinematic' },
  { id: 'neon', title: 'Neon' },
  { id: 'poster', title: 'Poster' },
  { id: 'portrait', title: 'Portrait' },
  { id: 'watercolor', title: 'Watercolor' },
];
const FALLBACK_MOTIONS = [
  { id: 'still', title: 'Still frame' },
  { id: 'pan', title: 'Slow pan' },
  { id: 'zoom', title: 'Slow zoom' },
];

function SceneCard({
  projectId,
  scene,
  styles,
  motions,
  onUpdated,
  onDeleted,
  onError,
}: {
  projectId: string;
  scene: MusicVideoScene;
  styles: { id: string; title: string }[];
  motions: { id: string; title: string }[];
  onUpdated: (scene: MusicVideoScene) => void;
  onDeleted: (sceneId: string) => void;
  onError: (message: string) => void;
}) {
  const [prompt, setPrompt] = useState(scene.prompt);
  const [style, setStyle] = useState(scene.style);
  const [motion, setMotion] = useState(scene.motion);
  const [duration, setDuration] = useState(scene.duration);
  const [busy, setBusy] = useState<'save' | 'image' | 'delete' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function save(): Promise<MusicVideoScene> {
    const saved = await updateMusicVideoScene(projectId, scene.id, {
      prompt,
      style,
      motion,
      duration,
    });
    onUpdated(saved);
    return saved;
  }

  async function handleSave() {
    if (busy) return;
    setBusy('save');
    setNotice(null);
    try {
      await save();
      setNotice('Scene saved.');
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  async function handleGenerate() {
    if (busy) return;
    setBusy('image');
    setNotice(null);
    try {
      await save();
      const generated = await generateMusicVideoSceneImage(projectId, scene.id);
      onUpdated(generated);
      setNotice(
        generated.image_generator === 'worker-model'
          ? 'Scene image made locally by the worker image model.'
          : 'Scene image made locally with the built-in demo renderer.',
      );
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  async function handleDelete() {
    if (busy) return;
    setBusy('delete');
    setNotice(null);
    try {
      await deleteMusicVideoScene(projectId, scene.id);
      onDeleted(scene.id);
    } catch (caught) {
      onError(errorMessage(caught));
      setBusy(null);
    }
  }

  return (
    <article className="mv-scene-card" data-scene={scene.id}>
      <div className="mv-scene-frame">
        {scene.image_url ? (
          <img
            src={scene.image_url}
            alt={`${scene.section} scene artwork`}
            loading="lazy"
          />
        ) : (
          <span className="mv-scene-placeholder">No scene image yet</span>
        )}
        <span className="mv-scene-index">Scene {scene.order}</span>
      </div>
      <div className="mv-scene-body">
        <div className="mv-scene-head">
          <strong>{scene.section}</strong>
          {scene.image_url && (
            <span className="imagine-badge">
              {scene.image_generator === 'worker-model' ? 'Local image model' : 'Local demo'}
            </span>
          )}
        </div>
        {scene.lyrics_excerpt && <p className="mv-scene-lyrics">{scene.lyrics_excerpt}</p>}
        <label className="field">
          <span className="field-label">Scene prompt</span>
          <textarea
            rows={2}
            value={prompt}
            maxLength={400}
            onChange={(event) => setPrompt(event.target.value)}
          />
        </label>
        <div className="mv-scene-row">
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
            <span className="field-label">Motion</span>
            <select value={motion} onChange={(event) => setMotion(event.target.value)}>
              {motions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Seconds</span>
            <select
              value={duration}
              onChange={(event) => setDuration(Number(event.target.value) || 4)}
            >
              {[2, 3, 4, 5, 6, 8, 10, 12].map((value) => (
                <option key={value} value={value}>
                  {value}s
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mv-scene-actions">
          <button
            type="button"
            className="primary-button"
            disabled={busy !== null}
            onClick={() => void handleGenerate()}
          >
            {busy === 'image' ? 'Making image…' : scene.image_url ? 'Regenerate image' : 'Generate image'}
          </button>
          <button
            type="button"
            className="secondary-button"
            disabled={busy !== null}
            onClick={() => void handleSave()}
          >
            {busy === 'save' ? 'Saving…' : 'Save scene'}
          </button>
          <button
            type="button"
            className="text-button"
            disabled={busy !== null}
            onClick={() => void handleDelete()}
          >
            {busy === 'delete' ? 'Removing…' : 'Remove'}
          </button>
        </div>
        {notice && <p className="field-hint">{notice}</p>}
      </div>
    </article>
  );
}

export function MusicVideoStudio() {
  const personas = usePersonasOptional()?.personas ?? [];
  const [presets, setPresets] = useState<MusicVideoPresets | null>(null);
  const [projects, setProjects] = useState<MusicVideoProject[]>([]);
  const [songs, setSongs] = useState<SingSong[]>([]);
  const [soundClipOptions, setSoundClipOptions] = useState<SoundClip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [songId, setSongId] = useState('');
  const [personaId, setPersonaId] = useState('');
  const [style, setStyle] = useState('cinematic');
  const [lyrics, setLyrics] = useState('');
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [renders, setRenders] = useState<MusicVideoRender[]>([]);
  const [rendering, setRendering] = useState(false);
  const [unifiedRendering, setUnifiedRendering] = useState(false);
  const [unifiedError, setUnifiedError] = useState<string | null>(null);
  const [soundIds, setSoundIds] = useState<string[]>([]);
  const [savingSound, setSavingSound] = useState(false);
  const [soundError, setSoundError] = useState<string | null>(null);
  const [lipSync, setLipSync] = useState<{ projectId: string; url: string; blob: Blob } | null>(
    null,
  );
  const [lipSyncBusy, setLipSyncBusy] = useState(false);
  const [editingProject, setEditingProject] = useState(false);
  const [pTitle, setPTitle] = useState('');
  const [pSongId, setPSongId] = useState('');
  const [pPersonaId, setPPersonaId] = useState('');
  const [pStyle, setPStyle] = useState('cinematic');
  const [savingProject, setSavingProject] = useState(false);
  const [sceneFilter, setSceneFilter] = useState('');
  const [showMixMaster, setShowMixMaster] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      musicVideoPresets().catch(() => null),
      musicVideoProjects(),
      singSongs().catch(() => ({ songs: [] as SingSong[] })),
      soundClips().catch(() => ({ clips: [] as SoundClip[] })),
    ])
      .then(([presetData, projectData, songData, soundData]) => {
        if (cancelled) return;
        setPresets(presetData);
        if (presetData?.styles?.[0]?.id) setStyle(presetData.styles[0].id);
        setProjects(projectData.projects);
        setSelectedId((current) => current ?? projectData.projects[0]?.id ?? null);
        setSongs(songData.songs);
        setSoundClipOptions(soundData.clips);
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

  const styles = presets?.styles?.length ? presets.styles : FALLBACK_STYLES;
  const motions = presets?.motions?.length ? presets.motions : FALLBACK_MOTIONS;

  const selected = useMemo(
    () => projects.find((project) => project.id === selectedId) ?? null,
    [projects, selectedId],
  );
  const filteredScenes = useMemo(() => {
    if (!selected) return [];
    const query = sceneFilter.trim().toLowerCase();
    if (!query) return selected.scenes;
    return selected.scenes.filter((scene) =>
      [scene.section, scene.lyrics_excerpt, scene.prompt].join(' ').toLowerCase().includes(query),
    );
  }, [selected, sceneFilter]);

  useEffect(() => {
    setLipSync((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return null;
    });
    setEditingProject(false);
    setSceneFilter('');
  }, [selectedId]);

  useEffect(() => {
    setSoundIds(selected?.sound_ids ?? []);
    setSoundError(null);
    setUnifiedError(null);
  }, [selectedId]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedId) {
      setRenders([]);
      return;
    }
    musicVideoRenders(selectedId)
      .then((data) => {
        if (!cancelled) setRenders(data.renders);
      })
      .catch(() => {
        if (!cancelled) setRenders([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const selectedSong = useMemo(
    () => songs.find((song) => song.id === songId) ?? null,
    [songs, songId],
  );

  function replaceProject(updated: MusicVideoProject) {
    setProjects((previous) =>
      previous.map((project) => (project.id === updated.id ? updated : project)),
    );
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    const cleaned = title.trim();
    if (!cleaned || creating) return;
    setCreating(true);
    setError(null);
    try {
      const project = await createMusicVideoProject({
        title: cleaned,
        songId,
        personaId,
        lyrics,
        style,
      });
      setProjects((previous) => [project, ...previous]);
      setSelectedId(project.id);
      setTitle('');
      setSongId('');
      setPersonaId('');
      setLyrics('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteProject(projectId: string) {
    setError(null);
    try {
      await deleteMusicVideoProject(projectId);
      const remaining = projects.filter((project) => project.id !== projectId);
      setProjects(remaining);
      if (selectedId === projectId) {
        setSelectedId(remaining[0]?.id ?? null);
        setRenders([]);
      }
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  function startEditProject() {
    if (!selected) return;
    setEditingProject(true);
    setPTitle(selected.title);
    setPSongId(selected.song_id);
    setPPersonaId(selected.persona_id);
    setPStyle(selected.style);
  }

  async function handleSaveProject() {
    if (!selected || savingProject) return;
    if (!pTitle.trim()) return;
    setSavingProject(true);
    setError(null);
    try {
      const updated = await updateMusicVideoProject(selected.id, {
        title: pTitle.trim(),
        songId: pSongId,
        personaId: pPersonaId,
        style: pStyle,
      });
      replaceProject(updated);
      setEditingProject(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingProject(false);
    }
  }

  async function handleAddScene() {
    if (!selected || adding) return;
    setAdding(true);
    setError(null);
    try {
      await addMusicVideoScene(selected.id, {
        section: `Scene ${selected.scenes.length + 1}`,
        prompt: `${selected.title}, scene ${selected.scenes.length + 1}`,
        style: selected.style,
      });
      const refreshed = await musicVideoProjects();
      setProjects(refreshed.projects);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAdding(false);
    }
  }

  async function handleRender() {
    if (!selected || rendering || selected.scenes.length === 0) return;
    setRendering(true);
    setError(null);
    try {
      const record = await renderMusicVideoProject(selected.id);
      setRenders((previous) => [record, ...previous]);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setRendering(false);
    }
  }

  async function handleRenderUnified() {
    if (!selected || unifiedRendering || selected.scenes.length === 0) return;
    if (!selected.persona_id) {
      setUnifiedError(
        'Choose a performer persona for this project before rendering scenes with lip-sync.',
      );
      return;
    }
    setUnifiedRendering(true);
    setUnifiedError(null);
    try {
      const record = await renderMusicVideoProjectUnified(selected.id, selected.persona_id);
      setRenders((previous) => [record, ...previous]);
    } catch (caught) {
      setUnifiedError(errorMessage(caught));
    } finally {
      setUnifiedRendering(false);
    }
  }

  function handleToggleSound(clipId: string) {
    setSoundError(null);
    setSoundIds((previous) => {
      if (previous.includes(clipId)) {
        return previous.filter((id) => id !== clipId);
      }
      if (previous.length >= 3) return previous;
      return [...previous, clipId];
    });
  }

  async function handleSaveSoundBacking() {
    if (!selected || savingSound) return;
    setSavingSound(true);
    setSoundError(null);
    const nextIds = soundIds;
    try {
      const updated = await updateMusicVideoProject(selected.id, { soundIds: nextIds });
      replaceProject(updated);
      setSoundIds(updated.sound_ids ?? nextIds);
    } catch (caught) {
      setSoundError(errorMessage(caught));
    } finally {
      setSavingSound(false);
    }
  }

  async function handleLipSync() {
    if (!selected || lipSyncBusy || !selected.song_id || !selected.persona_id) return;
    setLipSyncBusy(true);
    setError(null);
    try {
      const blob = await createSingClip(selected.song_id, selected.persona_id);
      const url = URL.createObjectURL(blob);
      setLipSync((current) => {
        if (current) URL.revokeObjectURL(current.url);
        return { projectId: selected.id, url, blob };
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLipSyncBusy(false);
    }
  }

  async function handleDeleteRender(renderId: string) {
    setError(null);
    try {
      await deleteMusicVideoRender(renderId);
      setRenders((previous) => previous.filter((item) => item.id !== renderId));
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  function handleSceneUpdated(updated: MusicVideoScene) {
    if (!selected) return;
    replaceProject({
      ...selected,
      scenes: selected.scenes.map((scene) => (scene.id === updated.id ? updated : scene)),
    });
  }

  function handleSceneDeleted(sceneId: string) {
    if (!selected) return;
    const remaining = selected.scenes
      .filter((scene) => scene.id !== sceneId)
      .map((scene, index) => ({ ...scene, order: index + 1 }));
    replaceProject({ ...selected, scenes: remaining });
  }

  return (
    <div className="studio-page mv-studio">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Music Video Studio</p>
          <h1>Turn a song into a scene board</h1>
          <p className="studio-lede">
            Pick a Sing song or write your own lyric beats, plan one scene per beat, describe the
            artwork and let the local image model or the built-in demo renderer draw each frame.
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
      {loading && <p className="field-hint">Opening Music Video Studio…</p>}

      <div className="creator-grid mv-grid">
        <section className="creator-card" aria-label="New music video project">
          <p className="eyebrow">Step 1</p>
          <h2>Plan the video</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Project title</span>
              <input
                type="text"
                value={title}
                maxLength={120}
                placeholder="e.g. Midnight City"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Song from Sing (optional)</span>
              <select value={songId} onChange={(event) => setSongId(event.target.value)}>
                <option value="">No song yet — plan from lyrics</option>
                {songs.map((song) => (
                  <option key={song.id} value={song.id}>
                    {song.title} · {song.style_title}
                  </option>
                ))}
              </select>
              {selectedSong && (
                <span className="field-hint">
                  {selectedSong.style_title} · {selectedSong.seconds}s ·{' '}
                  {selectedSong.generator === 'worker-model' ? 'Local music model' : 'Local synth demo'}
                </span>
              )}
            </label>

            <label className="field">
              <span className="field-label">Performer persona (optional)</span>
              <select value={personaId} onChange={(event) => setPersonaId(event.target.value)}>
                <option value="">No persona reference</option>
                {personas.map((persona) => (
                  <option key={persona.id} value={persona.id}>
                    {persona.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span className="field-label">Default scene style</span>
              <select value={style} onChange={(event) => setStyle(event.target.value)}>
                {styles.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span className="field-label">Lyrics or scene beats (one per line)</span>
              <textarea
                rows={5}
                value={lyrics}
                maxLength={4000}
                placeholder={'[Verse]\nNeon rain on the avenue\n[Chorus]\nWe run into the night'}
                onChange={(event) => setLyrics(event.target.value)}
              />
              <span className="field-hint">
                Leave blank for a four-scene outline (Verse 1, Chorus, Verse 2, Finale). Bracketed
                headers like [Chorus] set the scene section.
              </span>
            </label>

            {presets?.note && <p className="creator-note">{presets.note}</p>}

            <div className="creator-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={creating || !title.trim()}
              >
                {creating ? 'Planning locally…' : 'Create scene board'}
              </button>
            </div>
          </form>
        </section>

        <section className="creator-card" aria-label="Music video projects">
          <p className="eyebrow">Projects</p>
          <h2>Your scene boards</h2>
          {projects.length === 0 && !loading ? (
            <p className="field-hint">No music video projects yet. Plan one on the left.</p>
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
                      {project.scenes.length} scene{project.scenes.length === 1 ? '' : 's'}
                      {project.song_title ? ` · ${project.song_title}` : ''}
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
              onClick={() => void handleDeleteProject(selected.id)}
            >
              Delete this project
            </button>
          )}
        </section>
      </div>

      <details
        className="creator-card mv-mix-master-card"
        aria-label="Mix and master soundtrack"
        onToggle={(event) => setShowMixMaster(event.currentTarget.open)}
      >
        <summary>
          <strong>Mix and master audio</strong>
        </summary>
        {showMixMaster && <MixMasterPanel compact loadPresets={false} />}
      </details>

      {selected && (
        <section className="mv-board" aria-label="Scene board">
          <div className="mv-board-head">
            <div>
              <p className="eyebrow">Step 2 · Scene board</p>
              <h2>{selected.title}</h2>
              <p className="field-hint">
                {selected.song_title
                  ? `Song: ${selected.song_title}${selected.song_style_title ? ` (${selected.song_style_title})` : ''} · `
                  : 'No song attached · '}
                {selected.scenes.length} scene{selected.scenes.length === 1 ? '' : 's'} ·{' '}
                {selected.label} · local-only
              </p>
              {selected.song_audio_url && (
                <audio className="mv-song-audio" controls src={selected.song_audio_url} />
              )}
            </div>
            <div className="mv-board-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={editingProject}
                onClick={startEditProject}
              >
                Edit project
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={adding || selected.scenes.length >= 8}
                onClick={() => void handleAddScene()}
              >
                {adding ? 'Adding…' : 'Add scene'}
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={rendering || selected.scenes.length === 0}
                onClick={() => void handleRender()}
              >
                {rendering ? 'Rendering locally…' : 'Render preview'}
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={unifiedRendering || selected.scenes.length === 0}
                onClick={() => void handleRenderUnified()}
              >
                {unifiedRendering ? 'Rendering scenes + lip-sync…' : 'Render scenes + lip-sync'}
              </button>
              <a
                className="text-button"
                href={musicVideoBundleUrl(selected.id)}
                download={`${selected.id}-bundle.json`}
              >
                Download scene board JSON
              </a>
            </div>
          </div>

          <p className="creator-note">{selected.note}</p>
          {unifiedError && (
            <p className="inline-error" role="alert">
              {unifiedError}
            </p>
          )}

          <fieldset className="field" aria-label="Sound backing">
            <legend className="field-label">Sound backing</legend>
            {soundClipOptions.length === 0 ? (
              <p className="field-hint">
                No sound clips available yet. Create a clip in Sound Studio to add backing audio.
              </p>
            ) : (
              <>
                <div className="mv-scene-row">
                  {soundClipOptions.map((clip) => {
                    const checked = soundIds.includes(clip.id);
                    const disabled = savingSound || (!checked && soundIds.length >= 3);
                    return (
                      <label
                        key={clip.id}
                        className="field"
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled}
                          onChange={() => handleToggleSound(clip.id)}
                        />
                        <span>{clip.title || clip.preset_title || clip.id}</span>
                      </label>
                    );
                  })}
                </div>
                <span className="field-hint">
                  Choose up to 3 clips ({soundIds.length}/3 selected).
                </span>
                <div className="mv-scene-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={savingSound}
                    onClick={() => void handleSaveSoundBacking()}
                  >
                    {savingSound ? 'Saving…' : 'Save sound backing'}
                  </button>
                </div>
              </>
            )}
            {soundError && (
              <p className="inline-error" role="alert">
                {soundError}
              </p>
            )}
          </fieldset>

          {editingProject && (
            <div className="creator-form">
              <label className="field">
                <span className="field-label">Project title</span>
                <input
                  value={pTitle}
                  maxLength={120}
                  onChange={(event) => setPTitle(event.target.value)}
                />
              </label>
              <div className="mv-scene-row">
                <label className="field">
                  <span className="field-label">Song from Sing (optional)</span>
                  <select
                    value={pSongId}
                    onChange={(event) => setPSongId(event.target.value)}
                  >
                    <option value="">No song</option>
                    {songs.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="field-label">Default scene style</span>
                  <select value={pStyle} onChange={(event) => setPStyle(event.target.value)}>
                    {styles.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {personas.length > 0 && (
                <label className="field">
                  <span className="field-label">Performer persona (optional)</span>
                  <select
                    value={pPersonaId}
                    onChange={(event) => setPPersonaId(event.target.value)}
                  >
                    <option value="">No persona</option>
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
                  className="primary-button"
                  disabled={savingProject || !pTitle.trim()}
                  onClick={() => void handleSaveProject()}
                >
                  {savingProject ? 'Saving...' : 'Save project'}
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={savingProject}
                  onClick={() => setEditingProject(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {selected.song_id && selected.persona_id && (
            <div className="mv-lipsync" aria-label="Lip-sync singing clip">
              <div className="mv-render-head">
                <div>
                  <p className="eyebrow">Lip-sync singing clip</p>
                  <strong>Persona sings the Sing song with local lip-sync</strong>
                  <p className="field-hint">
                    Uses the local MuseTalk lip-sync path with the selected persona photo; the
                    clip is rendered in this browser session.
                  </p>
                </div>
                <div className="mv-board-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={lipSyncBusy}
                    onClick={() => void handleLipSync()}
                  >
                    {lipSyncBusy ? 'Rendering lip-sync…' : 'Make lip-sync clip'}
                  </button>
                </div>
              </div>
              {lipSync && lipSync.projectId === selected.id && (
                <>
                  <video
                    className="mv-render-media"
                    controls
                    loop
                    playsInline
                    src={lipSync.url}
                    aria-label={`AI-generated lip-sync clip: ${selected.title}`}
                  />
                  <div className="mv-board-actions">
                    <button
                      type="button"
                      className="text-button"
                      onClick={() =>
                        triggerBlobDownload(lipSync.blob, `avatar-music-video-${selected.id}.mp4`)
                      }
                    >
                      Download lip-sync clip
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          {selected.song_id && !selected.persona_id && (
            <p className="field-hint">
              Choose a performer persona when creating a project to make a lip-sync singing clip.
            </p>
          )}

          {renders.length > 0 && (
            <div className="mv-render-panel" aria-label="Latest render">
              {(() => {
                const latest = renders[0];
                return (
                  <>
                    <div className="mv-render-head">
                      <div>
                        <p className="eyebrow">Latest render</p>
                        <strong>
                          {latest.format.toUpperCase()} · {latest.duration_seconds}s ·{' '}
                          {latest.width}×{latest.height}
                        </strong>
                      </div>
                      <div className="mv-board-actions">
                        <a
                          className="primary-button"
                          href={latest.download_url}
                          download={latest.filename}
                        >
                          Download {latest.format.toUpperCase()}
                        </a>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => void handleDeleteRender(latest.id)}
                        >
                          Remove render
                        </button>
                      </div>
                    </div>
                    <div className="mv-render-stage">
                      {latest.format === 'mp4' ? (
                        <video
                          className="mv-render-media"
                          controls
                          src={latest.download_url}
                          aria-label={`Music video render: ${selected.title}`}
                        />
                      ) : (
                        <img
                          className="mv-render-media"
                          src={latest.download_url}
                          alt={`Music video render: ${selected.title}`}
                        />
                      )}
                    </div>
                    <p className="field-hint">
                      {latest.label} ·{' '}
                      {latest.audio_included
                        ? 'Song audio included'
                        : 'No audio muxed — play the song alongside'}
                      {latest.lip_sync_included ? ' · Lip-sync included' : ''} · {latest.note}
                    </p>
                    {renders.length > 1 && (
                      <p className="field-hint">
                        {renders.length - 1} older render{renders.length === 2 ? '' : 's'} kept
                        locally.
                      </p>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {selected.scenes.length > 0 && (
            <label className="field" style={{ maxWidth: 320 }}>
              <span className="field-label">Filter scenes</span>
              <input
                type="search"
                value={sceneFilter}
                placeholder="Section, lyrics or prompt"
                onChange={(event) => setSceneFilter(event.target.value)}
              />
            </label>
          )}
          {selected.scenes.length === 0 ? (
            <p className="field-hint">This project has no scenes. Add one to start planning.</p>
          ) : filteredScenes.length === 0 ? (
            <p className="field-hint">No scenes match this filter.</p>
          ) : (
            <div className="mv-scene-grid">
              {filteredScenes.map((scene) => (
                <SceneCard
                  key={scene.id}
                  projectId={selected.id}
                  scene={scene}
                  styles={styles}
                  motions={motions}
                  onUpdated={handleSceneUpdated}
                  onDeleted={handleSceneDeleted}
                  onError={setError}
                />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
