import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addPuppetScene,
  animatePuppetProject,
  createPuppetProject,
  deletePuppetProject,
  deletePuppetScene,
  PUPPET_PRESETS,
  puppetProjects,
  renderPuppetSceneNarration,
  scanPuppetProject,
  scribePuppetProject,
  updatePuppetProject,
  updatePuppetScene,
  type PuppetProject,
  type PuppetScene,
} from '../../api/puppet';
import { useLocalVoices } from '../../state/useLocalVoices';
import { ScribeSummary } from './ScribeSummary';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function PuppetStudio() {
  const { voices, voiceId, setVoiceId } = useLocalVoices();
  const [projects, setProjects] = useState<PuppetProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [moral, setMoral] = useState('');
  const [cast, setCast] = useState<string[]>(['fox', 'owl']);
  const [creating, setCreating] = useState(false);
  const [sTitle, setSTitle] = useState('');
  const [sSpeaker, setSSpeaker] = useState('');
  const [sText, setSText] = useState('');
  const [sSfx, setSSfx] = useState('');
  const [adding, setAdding] = useState(false);
  const [narrating, setNarrating] = useState<string | null>(null);
  const [editingSceneId, setEditingSceneId] = useState<string | null>(null);
  const [eTitle, setETitle] = useState('');
  const [eSpeakerId, setESpeakerId] = useState('');
  const [eText, setEText] = useState('');
  const [eSfx, setESfx] = useState('');
  const [savingScene, setSavingScene] = useState(false);
  const [editingPlay, setEditingPlay] = useState(false);
  const [ePlayTitle, setEPlayTitle] = useState('');
  const [ePlayMoral, setEPlayMoral] = useState('');
  const [savingPlay, setSavingPlay] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [sceneFilter, setSceneFilter] = useState('');
  const [scribing, setScribing] = useState(false);
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [scanReplace, setScanReplace] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [animating, setAnimating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    puppetProjects()
      .then((data) => {
        if (cancelled) return;
        setProjects(data.projects);
        setSelectedId((current) => current ?? data.projects[0]?.id ?? null);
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
  const filteredScenes = useMemo(() => {
    if (!selected) return [];
    const query = sceneFilter.trim().toLowerCase();
    if (!query) return selected.scenes;
    return selected.scenes.filter((scene) =>
      [scene.title, scene.text, scene.sound_effect].join(' ').toLowerCase().includes(query),
    );
  }, [selected, sceneFilter]);
  useEffect(() => {
    setCopiedScript(false);
  }, [selected?.id, selected?.scenes, selected?.title, selected?.moral]);
  useEffect(() => {
    setSceneFilter('');
  }, [selectedId]);

  function buildPlayScript(): string {
    if (!selected) return '';
    const lines = [`${selected.title} - play script`];
    if (selected.moral.trim()) {
      lines.push(`Practice: ${selected.moral.trim()}`);
    }
    lines.push('', `Cast: ${selected.cast.map((member) => member.name).join(', ')}`);
    if (selected.scenes.length === 0) {
      lines.push('', 'No scenes yet.');
      return lines.join('\n');
    }
    selected.scenes.forEach((scene) => {
      const speaker =
        selected.cast.find((member) => member.id === scene.speaker_id)?.name ??
        (scene.speaker_id || 'Narrator');
      lines.push('', `${scene.order}. ${scene.title || 'Scene'}`);
      lines.push(`${speaker}: ${scene.text.trim()}`);
      if (scene.sound_effect.trim()) {
        lines.push(`(Sound: ${scene.sound_effect.trim()})`);
      }
    });
    return lines.join('\n');
  }

  async function handleCopyScript() {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(buildPlayScript());
      setCopiedScript(true);
    } catch {
      setError('Could not copy the play script to the clipboard.');
    }
  }

  function replaceProject(updated: PuppetProject) {
    setProjects((previous) =>
      previous.map((project) => (project.id === updated.id ? updated : project)),
    );
  }

  function toggleCast(id: string) {
    setCast((previous) =>
      previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id],
    );
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim() || creating || cast.length === 0) return;
    setCreating(true);
    setError(null);
    try {
      const project = await createPuppetProject({ title: title.trim(), moral, cast });
      setProjects((previous) => [project, ...previous]);
      setSelectedId(project.id);
      setTitle('');
      setMoral('');
      setCast(['fox', 'owl']);
      setSSpeaker(project.cast[0]?.id ?? '');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteProject(projectId: string) {
    setError(null);
    try {
      await deletePuppetProject(projectId);
      const remaining = projects.filter((project) => project.id !== projectId);
      setProjects(remaining);
      if (selectedId === projectId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleScribe() {
    if (!selected || scribing) return;
    setScribing(true);
    setError(null);
    try {
      replaceProject(await scribePuppetProject(selected.id));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setScribing(false);
    }
  }

  async function handleAnimate() {
    if (!selected || animating) return;
    setAnimating(true);
    setError(null);
    try {
      replaceProject(await animatePuppetProject(selected.id));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAnimating(false);
    }
  }

  async function handleScan() {
    if (!selected || !scanFile || scanning) return;
    setScanning(true);
    setError(null);
    try {
      const updated = await scanPuppetProject(selected.id, scanFile, scanReplace);
      replaceProject(updated);
      setScanFile(null);
      setScanReplace(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setScanning(false);
    }
  }

  async function handleAddScene(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || adding || !sTitle.trim() || !sText.trim()) return;
    setAdding(true);
    setError(null);
    try {
      const scene = await addPuppetScene(selected.id, {
        title: sTitle.trim(),
        speakerId: sSpeaker,
        text: sText,
        soundEffect: sSfx,
      });
      replaceProject({ ...selected, scenes: [...selected.scenes, scene] });
      setSTitle('');
      setSText('');
      setSSfx('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAdding(false);
    }
  }

  async function handleNarration(sceneId: string) {
    if (!selected || narrating) return;
    setNarrating(sceneId);
    setError(null);
    try {
      const scene = await renderPuppetSceneNarration(selected.id, sceneId, voiceId);
      replaceProject({
        ...selected,
        scenes: selected.scenes.map((item) => (item.id === sceneId ? scene : item)),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setNarrating(null);
    }
  }

  function startEditPlay() {
    if (!selected) return;
    setEditingPlay(true);
    setEPlayTitle(selected.title);
    setEPlayMoral(selected.moral);
  }

  async function handleSavePlay() {
    if (!selected || savingPlay) return;
    if (!ePlayTitle.trim()) return;
    setSavingPlay(true);
    setError(null);
    try {
      const updated = await updatePuppetProject(selected.id, {
        title: ePlayTitle.trim(),
        moral: ePlayMoral,
      });
      replaceProject(updated);
      setEditingPlay(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingPlay(false);
    }
  }

  function startEditScene(scene: PuppetScene) {
    setEditingSceneId(scene.id);
    setETitle(scene.title);
    setESpeakerId(scene.speaker_id);
    setEText(scene.text);
    setESfx(scene.sound_effect);
  }

  async function handleSaveScene(sceneId: string) {
    if (!selected || savingScene) return;
    if (!eTitle.trim() || !eText.trim()) return;
    setSavingScene(true);
    setError(null);
    try {
      const updated = await updatePuppetScene(selected.id, sceneId, {
        title: eTitle.trim(),
        speakerId: eSpeakerId,
        text: eText,
        soundEffect: eSfx,
      });
      replaceProject({
        ...selected,
        scenes: selected.scenes.map((item) => (item.id === sceneId ? updated : item)),
      });
      setEditingSceneId(null);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingScene(false);
    }
  }

  async function handleDeleteScene(sceneId: string) {
    if (!selected) return;
    setError(null);
    try {
      await deletePuppetScene(selected.id, sceneId);
      replaceProject({
        ...selected,
        scenes: selected.scenes
          .filter((scene) => scene.id !== sceneId)
          .map((scene, index) => ({ ...scene, order: index + 1 })),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  const speakerName = (speakerId: string) =>
    selected?.cast.find((member) => member.id === speakerId)?.name ?? '';

  return (
    <div className="studio-page mv-studio">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Puppet Theater / Kids Play Studio</p>
          <h1>Write a gentle puppet play for kids</h1>
          <p className="studio-lede">
            Pick from the built-in puppet cast, write short scenes with a simple sound-effect cue
            and export a self-contained play reader for grown-ups and children to read together.
            No child voice or face cloning; voice acting is not applied yet.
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
      {loading && <p className="field-hint">Opening Puppet Theater…</p>}

      <div className="creator-grid mv-grid">
        <section className="creator-card" aria-label="New puppet play">
          <p className="eyebrow">Step 1</p>
          <h2>Start a play</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Play title</span>
              <input
                value={title}
                maxLength={120}
                placeholder="e.g. The Lost Lantern"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">What we practice (gentle moral)</span>
              <textarea
                rows={2}
                value={moral}
                maxLength={600}
                placeholder="e.g. Asking for help is brave."
                onChange={(event) => setMoral(event.target.value)}
              />
            </label>
            <fieldset className="field">
              <legend className="field-label">Puppet cast (built-in presets only)</legend>
              <div className="tt-npc-picker">
                {PUPPET_PRESETS.map((puppet) => (
                  <label key={puppet.id} className="tt-npc-check">
                    <input
                      type="checkbox"
                      checked={cast.includes(puppet.id)}
                      onChange={() => toggleCast(puppet.id)}
                    />
                    <span>
                      <strong>{puppet.name}</strong>
                      <small>{puppet.trait}</small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="creator-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={creating || !title.trim() || cast.length === 0}
              >
                {creating ? 'Creating locally…' : 'Create puppet play'}
              </button>
            </div>
          </form>
          <p className="eyebrow mv-list-label">Plays</p>
          {projects.length === 0 && !loading ? (
            <p className="field-hint">No puppet plays yet.</p>
          ) : (
            <ul className="mv-project-list">
              {projects.map((project) => (
                <li key={project.id}>
                  <button
                    type="button"
                    className={`mv-project-item ${project.id === selectedId ? 'is-active' : ''}`.trim()}
                    onClick={() => {
                      setSelectedId(project.id);
                      setSSpeaker(project.cast[0]?.id ?? '');
                    }}
                  >
                    <strong>{project.title}</strong>
                    <span>
                      {project.cast.length} puppet(s) · {project.scenes.length} scene(s)
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selected && (
            <button type="button" className="text-button" onClick={() => void handleDeleteProject(selected.id)}>
              Delete this play
            </button>
          )}
        </section>

        <section className="creator-card" aria-label="Add play scene">
          <p className="eyebrow">Step 2</p>
          <h2>Add a scene</h2>
          {selected ? (
            <form className="creator-form" onSubmit={(event) => void handleAddScene(event)}>
              <label className="field">
                <span className="field-label">Scene title</span>
                <input value={sTitle} maxLength={120} onChange={(event) => setSTitle(event.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Who speaks?</span>
                <select value={sSpeaker} onChange={(event) => setSSpeaker(event.target.value)}>
                  <option value="">Narrator</option>
                  {selected.cast.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Scene text</span>
                <textarea
                  rows={3}
                  value={sText}
                  maxLength={2000}
                  placeholder="Short lines that are easy to read aloud."
                  onChange={(event) => setSText(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Sound-effect cue (text only)</span>
                <input
                  value={sSfx}
                  maxLength={120}
                  placeholder="e.g. soft wind, a little bell"
                  onChange={(event) => setSSfx(event.target.value)}
                />
              </label>
              <div className="creator-actions">
                <button
                  type="submit"
                  className="secondary-button"
                  disabled={adding || !sTitle.trim() || !sText.trim()}
                >
                  {adding ? 'Adding…' : 'Add scene'}
                </button>
              </div>
            </form>
          ) : (
            <p className="field-hint">Create or pick a puppet play first.</p>
          )}
          {selected && (
            <div className="creator-form">
              <h3>Scan a document</h3>
              <label className="field">
                <span className="field-label">Play document</span>
                <input
                  type="file"
                  accept=".txt,.md,.csv,.docx,.pdf,image/*,text/plain,text/markdown,text/csv"
                  disabled={scanning}
                  onChange={(event) => setScanFile(event.target.files?.[0] ?? null)}
                />
                {scanFile && <span className="field-hint">{scanFile.name}</span>}
              </label>
              <label className="field-hint">
                <input
                  type="checkbox"
                  checked={scanReplace}
                  onChange={(event) => setScanReplace(event.target.checked)}
                />{' '}
                Replace existing play notes with scanned text
              </label>
              <div className="creator-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={scanning || !scanFile}
                  onClick={() => void handleScan()}
                >
                  {scanning ? 'Scanning document...' : 'Scan document'}
                </button>
              </div>
              {selected.scan && (
                <div className="clean-result" aria-label="Puppet scan preview">
                  <p className="field-hint">
                    Scanned {selected.scan.filename}: {selected.scan.chars} chars -{' '}
                    {selected.scan.words} words.{' '}
                    {selected.scan.updated_notes
                      ? 'Updated the play notes.'
                      : 'Kept the existing play notes.'}{' '}
                    {selected.scan.note}
                  </p>
                  <pre className="scan-text">{selected.scan.text.slice(0, 600)}</pre>
                </div>
              )}
            </div>
          )}
          {selected && <p className="creator-note">{selected.note}</p>}
        </section>
      </div>

      {selected && (
        <section className="mv-board" aria-label="Puppet play scenes">
          <div className="mv-board-head">
            <div>
              <p className="eyebrow">Step 3 · Play script</p>
              <h2>{selected.title}</h2>
              <p className="field-hint">
                {selected.moral ? `Practice: ${selected.moral} · ` : ''}
                {selected.scenes.length} scene(s) · {selected.label}
              </p>
            </div>
            <div className="mv-board-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={animating}
                onClick={() => void handleAnimate()}
              >
                {animating ? 'Checking animation worker...' : 'Animate puppet performance'}
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={scribing || selected.scenes.length === 0}
                onClick={() => void handleScribe()}
              >
                {scribing ? 'Labeling speakers...' : 'Label speakers & chapters'}
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={editingPlay}
                onClick={startEditPlay}
              >
                Edit play
              </button>
              <a className="primary-button" href={selected.export_url} download={`${selected.id}-puppet-play.html`}>
                Download play HTML
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=pdf')}
                download={`${selected.id}-puppet-play.pdf`}
              >
                Download script PDF
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=json')}
                download={`${selected.id}-puppet-play.json`}
              >
                Download play JSON
              </a>
              <button
                type="button"
                className="secondary-button"
                onClick={() => void handleCopyScript()}
              >
                {copiedScript ? 'Play script copied' : 'Copy play script'}
              </button>
              <a className="secondary-button" href={selected.page_url} target="_blank" rel="noreferrer">
                Open play reader
              </a>
            </div>
          </div>
          <p className="field-hint">
            Puppet performance video needs local gesture/animation worker; no fake animation is
            produced.
          </p>
          {editingPlay && (
            <div className="creator-form">
              <label className="field">
                <span className="field-label">Play title</span>
                <input
                  value={ePlayTitle}
                  maxLength={120}
                  onChange={(event) => setEPlayTitle(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">What we practice</span>
                <input
                  value={ePlayMoral}
                  maxLength={600}
                  onChange={(event) => setEPlayMoral(event.target.value)}
                />
              </label>
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={savingPlay || !ePlayTitle.trim()}
                  onClick={() => void handleSavePlay()}
                >
                  {savingPlay ? 'Saving...' : 'Save play'}
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={savingPlay}
                  onClick={() => setEditingPlay(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          <label className="field" style={{ maxWidth: 320 }}>
            <span className="field-label">Narration voice (local TTS)</span>
            <select value={voiceId} onChange={(event) => setVoiceId(event.target.value)}>
              {voices.length === 0 ? (
                <option value="default">Default voice</option>
              ) : (
                voices.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.name}
                  </option>
                ))
              )}
            </select>
          </label>
          {selected.scribe && (
            <ScribeSummary result={selected.scribe} label="Puppet scribe" />
          )}
          <div className="tt-cast-grid">
            {selected.cast.map((member) => (
              <article key={member.id} className="tt-cast-card">
                <span className="eyebrow">Puppet</span>
                <h3>{member.name}</h3>
                <p className="field-hint">{member.trait}</p>
              </article>
            ))}
          </div>
          {selected.scenes.length > 0 && (
            <label className="field" style={{ maxWidth: 320 }}>
              <span className="field-label">Filter scenes</span>
              <input
                type="search"
                value={sceneFilter}
                placeholder="Title, text or sound effect"
                onChange={(event) => setSceneFilter(event.target.value)}
              />
            </label>
          )}
          {selected.scenes.length === 0 ? (
            <p className="field-hint">No scenes yet. Add the first scene above.</p>
          ) : filteredScenes.length === 0 ? (
            <p className="field-hint">No scenes match this filter.</p>
          ) : (
            <div className="mv-scene-grid">
              {filteredScenes.map((scene) => (
                <article key={scene.id} className="clean-result ad-cue">
                  <div className="mv-scene-head">
                    <strong>
                      {scene.order}. {scene.title}
                    </strong>
                    <span className="imagine-badge">
                      {speakerName(scene.speaker_id) || 'Narrator'}
                    </span>
                  </div>
                  <p className="mv-scene-lyrics">{scene.text}</p>
                  {scene.sound_effect && (
                    <p className="field-hint">Sound: {scene.sound_effect}</p>
                  )}
                  <div className="creator-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={narrating !== null}
                      onClick={() => void handleNarration(scene.id)}
                    >
                      {narrating === scene.id
                        ? 'Synthesizing…'
                        : scene.narration_ready
                          ? 'Regenerate narration'
                          : 'Generate narration'}
                    </button>
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={narrating !== null || editingSceneId === scene.id}
                      onClick={() => startEditScene(scene)}
                    >
                      Edit scene
                    </button>
                    <button type="button" className="text-button" onClick={() => void handleDeleteScene(scene.id)}>
                      Remove scene
                    </button>
                  </div>
                  {editingSceneId === scene.id && (
                    <div className="creator-form">
                      <label className="field">
                        <span className="field-label">Scene title</span>
                        <input
                          value={eTitle}
                          maxLength={120}
                          onChange={(event) => setETitle(event.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Speaker</span>
                        <select
                          value={eSpeakerId}
                          onChange={(event) => setESpeakerId(event.target.value)}
                        >
                          <option value="">Narrator</option>
                          {selected.cast.map((member) => (
                            <option key={member.id} value={member.id}>
                              {member.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span className="field-label">Scene text</span>
                        <textarea
                          rows={3}
                          value={eText}
                          maxLength={2000}
                          onChange={(event) => setEText(event.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Sound effect</span>
                        <input
                          value={eSfx}
                          maxLength={120}
                          onChange={(event) => setESfx(event.target.value)}
                        />
                      </label>
                      <p className="field-hint">
                        Changing the speaker or text removes the old local narration audio; generate
                        it again after saving.
                      </p>
                      <div className="creator-actions">
                        <button
                          type="button"
                          className="primary-button"
                          disabled={savingScene || !eTitle.trim() || !eText.trim()}
                          onClick={() => void handleSaveScene(scene.id)}
                        >
                          {savingScene ? 'Saving...' : 'Save scene'}
                        </button>
                        <button
                          type="button"
                          className="text-button"
                          disabled={savingScene}
                          onClick={() => setEditingSceneId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                  {scene.narration_ready && scene.narration_url && (
                    <div className="clean-result">
                      <span className="field-label">
                        {scene.narration_label ?? 'Synthetic narration'} (local TTS)
                      </span>
                      <audio
                        controls
                        src={scene.narration_url}
                        aria-label={`Narration: ${scene.title}`}
                      />
                      <p className="field-hint">{scene.narration_note}</p>
                      <a
                        className="text-button"
                        href={scene.narration_url}
                        download={`${selected.id}-${scene.id}-narration.wav`}
                      >
                        Download narration WAV
                      </a>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
