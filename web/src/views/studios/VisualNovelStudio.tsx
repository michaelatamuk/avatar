import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addVisualNovelScene,
  createVisualNovelProject,
  deleteVisualNovelProject,
  deleteVisualNovelScene,
  generateVisualNovelSceneImage,
  narrateVisualNovelScene,
  scanVisualNovelProject,
  scribeVisualNovelProject,
  updateVisualNovelScene,
  visualNovelProjects,
  type VisualNovelProject,
  type VisualNovelScene,
} from '../../api/visualNovel';
import { ScribeSummary } from './ScribeSummary';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

const STYLES = [
  { id: 'watercolor', title: 'Watercolor' },
  { id: 'cinematic', title: 'Cinematic' },
  { id: 'neon', title: 'Neon' },
  { id: 'poster', title: 'Poster' },
  { id: 'portrait', title: 'Portrait' },
];

function SceneChoices({
  projectId,
  scene,
  scenes,
  onUpdated,
  onError,
}: {
  projectId: string;
  scene: VisualNovelScene;
  scenes: VisualNovelScene[];
  onUpdated: (scene: VisualNovelScene) => void;
  onError: (message: string) => void;
}) {
  const [rows, setRows] = useState<{ label: string; target_scene_id: string }[]>(() =>
    (scene.choices ?? []).map((choice) => ({
      label: choice.label,
      target_scene_id: choice.target_scene_id,
    })),
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const targets = scenes.filter((item) => item.id !== scene.id);

  useEffect(() => {
    setRows(
      (scene.choices ?? []).map((choice) => ({
        label: choice.label,
        target_scene_id: choice.target_scene_id,
      })),
    );
  }, [scene.id, scene.choices]);

  function addRow() {
    if (rows.length >= 6 || targets.length === 0) return;
    setRows([...rows, { label: '', target_scene_id: targets[0].id }]);
    setSaved(false);
  }

  function updateRow(index: number, patch: Partial<{ label: string; target_scene_id: string }>) {
    setRows(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)));
    setSaved(false);
  }

  function removeRow(index: number) {
    setRows(rows.filter((_, rowIndex) => rowIndex !== index));
    setSaved(false);
  }

  async function handleSave() {
    if (saving) return;
    if (rows.some((row) => !row.label.trim() || !row.target_scene_id)) {
      onError('Each choice needs a label and a target scene.');
      return;
    }
    setSaving(true);
    try {
      const updated = await updateVisualNovelScene(projectId, scene.id, {
        choices: rows.map((row) => ({
          label: row.label.trim(),
          target_scene_id: row.target_scene_id,
        })),
      });
      onUpdated(updated);
      setSaved(true);
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="creator-form" aria-label={`Choices for ${scene.title}`}>
      <p className="field-label">Branching choices (optional)</p>
      <p className="field-hint">
        Scenes with choices show choice buttons in the HTML reader instead of Next. Up to 6.
      </p>
      {targets.length === 0 ? (
        <p className="field-hint">Add another scene first to create choices.</p>
      ) : (
        <>
          {rows.map((row, index) => (
            <div key={index} className="mv-scene-row">
              <label className="field">
                <span className="field-label">Choice label</span>
                <input
                  value={row.label}
                  maxLength={80}
                  placeholder="Open the gate"
                  onChange={(event) => updateRow(index, { label: event.target.value })}
                />
              </label>
              <label className="field">
                <span className="field-label">Go to scene</span>
                <select
                  value={row.target_scene_id}
                  onChange={(event) => updateRow(index, { target_scene_id: event.target.value })}
                >
                  {targets.map((target) => (
                    <option key={target.id} value={target.id}>
                      {target.order}. {target.title}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="text-button"
                onClick={() => removeRow(index)}
              >
                Remove choice
              </button>
            </div>
          ))}
          <div className="creator-actions">
            <button
              type="button"
              className="secondary-button"
              disabled={saving || rows.length >= 6}
              onClick={addRow}
            >
              Add choice
            </button>
            <button
              type="button"
              className="primary-button"
              disabled={saving}
              onClick={() => void handleSave()}
            >
              {saving ? 'Saving...' : 'Save choices'}
            </button>
            {saved && <span className="field-hint">Choices saved.</span>}
          </div>
        </>
      )}
    </div>
  );
}

export function VisualNovelStudio() {
  const [projects, setProjects] = useState<VisualNovelProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [premise, setPremise] = useState('');
  const [style, setStyle] = useState('watercolor');
  const [creating, setCreating] = useState(false);
  const [sTitle, setSTitle] = useState('');
  const [sSpeaker, setSSpeaker] = useState('');
  const [sText, setSText] = useState('');
  const [sPrompt, setSPrompt] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [editingSceneId, setEditingSceneId] = useState<string | null>(null);
  const [eTitle, setETitle] = useState('');
  const [eSpeaker, setESpeaker] = useState('');
  const [eText, setEText] = useState('');
  const [ePrompt, setEPrompt] = useState('');
  const [savingScene, setSavingScene] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [sceneFilter, setSceneFilter] = useState('');
  const [scribing, setScribing] = useState(false);
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [scanReplace, setScanReplace] = useState(false);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    let cancelled = false;
    visualNovelProjects()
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
      [scene.title, scene.speaker, scene.text, scene.prompt]
        .join(' ')
        .toLowerCase()
        .includes(query),
    );
  }, [selected, sceneFilter]);
  useEffect(() => {
    setCopiedScript(false);
  }, [selected?.id, selected?.scenes]);
  useEffect(() => {
    setSceneFilter('');
  }, [selectedId]);

  function buildStoryScript(): string {
    if (!selected) return '';
    const lines = [`${selected.title} - story script`];
    if (selected.premise.trim()) {
      lines.push('', selected.premise.trim());
    }
    if (selected.scenes.length === 0) {
      lines.push('', 'No scenes yet.');
      return lines.join('\n');
    }
    selected.scenes.forEach((scene) => {
      lines.push('', `${scene.order}. ${scene.title || 'Scene'}`);
      if (scene.speaker.trim()) {
        lines.push(`Speaker: ${scene.speaker.trim()}`);
      }
      if (scene.text.trim()) {
        lines.push(scene.text.trim());
      }
      const choices = scene.choices ?? [];
      if (choices.length > 0) {
        lines.push('Choices:');
        choices.forEach((choice) => {
          const target = selected.scenes.find((item) => item.id === choice.target_scene_id);
          lines.push(`- ${choice.label}${target ? ` -> scene ${target.order}` : ''}`);
        });
      }
    });
    return lines.join('\n');
  }

  async function handleCopyScript() {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(buildStoryScript());
      setCopiedScript(true);
    } catch {
      setError('Could not copy the story script to the clipboard.');
    }
  }

  function replaceProject(updated: VisualNovelProject) {
    setProjects((previous) =>
      previous.map((project) => (project.id === updated.id ? updated : project)),
    );
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim() || creating) return;
    setCreating(true);
    setError(null);
    try {
      const project = await createVisualNovelProject({
        title: title.trim(),
        premise,
        style,
      });
      setProjects((previous) => [project, ...previous]);
      setSelectedId(project.id);
      setTitle('');
      setPremise('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteProject(projectId: string) {
    setError(null);
    try {
      await deleteVisualNovelProject(projectId);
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
      replaceProject(await scribeVisualNovelProject(selected.id));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setScribing(false);
    }
  }

  async function handleScan() {
    if (!selected || !scanFile || scanning) return;
    setScanning(true);
    setError(null);
    try {
      const updated = await scanVisualNovelProject(selected.id, scanFile, scanReplace);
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
    if (!selected || adding || !sTitle.trim()) return;
    setAdding(true);
    setError(null);
    try {
      const scene = await addVisualNovelScene(selected.id, {
        title: sTitle.trim(),
        speaker: sSpeaker,
        text: sText,
        prompt: sPrompt,
      });
      replaceProject({ ...selected, scenes: [...selected.scenes, scene] });
      setSTitle('');
      setSSpeaker('');
      setSText('');
      setSPrompt('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAdding(false);
    }
  }

  async function handleGenerate(sceneId: string) {
    if (!selected || busy) return;
    setBusy(sceneId);
    setError(null);
    try {
      const scene = await generateVisualNovelSceneImage(selected.id, sceneId);
      replaceProject({
        ...selected,
        scenes: selected.scenes.map((item) => (item.id === sceneId ? scene : item)),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  async function handleNarration(sceneId: string) {
    if (!selected || busy) return;
    setBusy(sceneId);
    setError(null);
    try {
      const scene = await narrateVisualNovelScene(selected.id, sceneId);
      replaceProject({
        ...selected,
        scenes: selected.scenes.map((item) => (item.id === sceneId ? scene : item)),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  function startEditScene(scene: VisualNovelScene) {
    setEditingSceneId(scene.id);
    setETitle(scene.title);
    setESpeaker(scene.speaker);
    setEText(scene.text);
    setEPrompt(scene.prompt);
  }

  async function handleSaveScene(sceneId: string) {
    if (!selected || savingScene) return;
    if (!eTitle.trim() || !ePrompt.trim()) return;
    setSavingScene(true);
    setError(null);
    try {
      const updated = await updateVisualNovelScene(selected.id, sceneId, {
        title: eTitle.trim(),
        speaker: eSpeaker,
        text: eText,
        prompt: ePrompt.trim(),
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
    if (!selected || busy) return;
    setBusy(sceneId);
    setError(null);
    try {
      await deleteVisualNovelScene(selected.id, sceneId);
      replaceProject({
        ...selected,
        scenes: selected.scenes
          .filter((item) => item.id !== sceneId)
          .map((item, index) => ({
            ...item,
            order: index + 1,
            choices: (item.choices ?? []).filter(
              (choice) => choice.target_scene_id !== sceneId,
            ),
          })),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="studio-page mv-studio">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Interactive Story / Visual Novel Studio</p>
          <h1>Write an illustrated story</h1>
          <p className="studio-lede">
            Write ordered scenes with speaker text, generate local scene illustrations and export
            a self-contained playable HTML reader with Next/Back or branching choices. Scenes
            without choices continue in order; branch flags and inventory apply in the reader and
            synthetic scene voice acting can be added locally.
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
      {loading && <p className="field-hint">Opening Visual Novel Studio…</p>}

      <div className="creator-grid mv-grid">
        <section className="creator-card" aria-label="New visual novel">
          <p className="eyebrow">Step 1</p>
          <h2>Start a story</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Story title</span>
              <input
                value={title}
                maxLength={120}
                placeholder="e.g. The Lantern Road"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Premise</span>
              <textarea
                rows={3}
                value={premise}
                maxLength={1200}
                onChange={(event) => setPremise(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Default illustration style</span>
              <select value={style} onChange={(event) => setStyle(event.target.value)}>
                {STYLES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
            <div className="creator-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={creating || !title.trim()}
              >
                {creating ? 'Creating locally…' : 'Create story'}
              </button>
            </div>
          </form>
          <p className="eyebrow mv-list-label">Stories</p>
          {projects.length === 0 && !loading ? (
            <p className="field-hint">No stories yet.</p>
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
                    <span>{project.scenes.length} scene(s)</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selected && (
            <button
              type="button"
              className="text-button"
              onClick={() => void handleDeleteProject(selected.id)}
            >
              Delete this story
            </button>
          )}
        </section>

        <section className="creator-card" aria-label="Add story scene">
          <p className="eyebrow">Step 2</p>
          <h2>Add a scene</h2>
          {selected ? (
            <form className="creator-form" onSubmit={(event) => void handleAddScene(event)}>
              <label className="field">
                <span className="field-label">Scene title</span>
                <input
                  value={sTitle}
                  maxLength={120}
                  placeholder="e.g. The gate"
                  onChange={(event) => setSTitle(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Speaker</span>
                <input value={sSpeaker} maxLength={80} onChange={(event) => setSSpeaker(event.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Scene text</span>
                <textarea
                  rows={3}
                  value={sText}
                  maxLength={4000}
                  onChange={(event) => setSText(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Illustration prompt</span>
                <input
                  value={sPrompt}
                  maxLength={400}
                  placeholder="Describe the picture for this scene"
                  onChange={(event) => setSPrompt(event.target.value)}
                />
              </label>
              <div className="creator-actions">
                <button
                  type="submit"
                  className="secondary-button"
                  disabled={adding || !sTitle.trim()}
                >
                  {adding ? 'Adding…' : 'Add scene'}
                </button>
              </div>
            </form>
          ) : (
            <p className="field-hint">Create or pick a story first.</p>
          )}
          {selected && (
            <div className="creator-form">
              <h3>Scan a document</h3>
              <label className="field">
                <span className="field-label">Story document</span>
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
                Replace existing story notes with scanned text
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
                <div className="clean-result" aria-label="Visual Novel scan preview">
                  <p className="field-hint">
                    Scanned {selected.scan.filename}: {selected.scan.chars} chars -{' '}
                    {selected.scan.words} words.{' '}
                    {selected.scan.updated_notes
                      ? 'Updated the story notes.'
                      : 'Kept the existing story notes.'}{' '}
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
        <section className="mv-board" aria-label="Story scenes">
          <div className="mv-board-head">
            <div>
              <p className="eyebrow">Step 3 · Scenes</p>
              <h2>{selected.title}</h2>
              <p className="field-hint">
                {selected.scenes.length} scene(s) · {selected.label} · linear or choice reader
              </p>
            </div>
            <div className="mv-board-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={scribing || selected.scenes.every((scene) => !scene.text.trim())}
                onClick={() => void handleScribe()}
              >
                {scribing ? 'Labeling speakers...' : 'Label speakers & chapters'}
              </button>
              <a className="primary-button" href={selected.export_url} download={`${selected.id}-story.html`}>
                Download story HTML
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=pdf')}
                download={`${selected.id}-story.pdf`}
              >
                Download story PDF
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=json')}
                download={`${selected.id}-story.json`}
              >
                Download story JSON
              </a>
              <button
                type="button"
                className="secondary-button"
                onClick={() => void handleCopyScript()}
              >
                {copiedScript ? 'Story script copied' : 'Copy story script'}
              </button>
              <a className="secondary-button" href={selected.page_url} target="_blank" rel="noreferrer">
                Open playable story
              </a>
            </div>
          </div>
          {selected.scribe && (
            <ScribeSummary result={selected.scribe} label="Visual Novel scribe" />
          )}
          {selected.scenes.length > 0 && (
            <label className="field" style={{ maxWidth: 320 }}>
              <span className="field-label">Filter scenes</span>
              <input
                type="search"
                value={sceneFilter}
                placeholder="Title, speaker, text or prompt"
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
              {filteredScenes.map((scene: VisualNovelScene) => (
                <article key={scene.id} className="mv-scene-card" data-scene={scene.id}>
                  <div className="mv-scene-frame">
                    {scene.image_url ? (
                      <img src={scene.image_url} alt={`Scene illustration: ${scene.title}`} loading="lazy" />
                    ) : (
                      <span className="mv-scene-placeholder">No illustration yet</span>
                    )}
                    <span className="mv-scene-index">Scene {scene.order}</span>
                  </div>
                  <div className="mv-scene-body">
                    <div className="mv-scene-head">
                      <strong>{scene.title}</strong>
                      {scene.image_url && (
                        <span className="imagine-badge">
                          {scene.image_generator === 'worker-model' ? 'Local image model' : 'Local demo'}
                        </span>
                      )}
                    </div>
                    {scene.speaker && <p className="field-hint">{scene.speaker}</p>}
                    {scene.text && <p className="mv-scene-lyrics">{scene.text}</p>}
                    {scene.narration_ready && scene.narration_url && (
                      <div className="creator-note">
                        <span className="field-label">Synthetic narration (local TTS)</span>
                        <audio controls src={scene.narration_url} aria-label={`Narration: ${scene.title}`} />
                      </div>
                    )}
                    <p className="field-hint">{scene.prompt}</p>
                    <div className="mv-scene-actions">
                      <button
                        type="button"
                        className="primary-button"
                        disabled={busy !== null}
                        onClick={() => void handleGenerate(scene.id)}
                      >
                        {busy === scene.id ? 'Making image…' : scene.image_url ? 'Regenerate image' : 'Generate image'}
                      </button>
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={busy !== null}
                        onClick={() => void handleNarration(scene.id)}
                      >
                        {busy === scene.id ? 'Generating narration...' : scene.narration_ready ? 'Regenerate narration' : 'Generate narration'}
                      </button>
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={busy !== null || editingSceneId === scene.id}
                        onClick={() => startEditScene(scene)}
                      >
                        Edit scene
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        disabled={busy !== null}
                        onClick={() => void handleDeleteScene(scene.id)}
                      >
                        Remove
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
                          <input
                            value={eSpeaker}
                            maxLength={80}
                            onChange={(event) => setESpeaker(event.target.value)}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Scene text</span>
                          <textarea
                            rows={4}
                            value={eText}
                            maxLength={4000}
                            onChange={(event) => setEText(event.target.value)}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Illustration prompt</span>
                          <input
                            value={ePrompt}
                            maxLength={400}
                            onChange={(event) => setEPrompt(event.target.value)}
                          />
                        </label>
                        <div className="creator-actions">
                          <button
                            type="button"
                            className="primary-button"
                            disabled={savingScene || !eTitle.trim() || !ePrompt.trim()}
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
                    <SceneChoices
                      projectId={selected.id}
                      scene={scene}
                      scenes={selected.scenes}
                      onUpdated={(updated) =>
                        replaceProject({
                          ...selected,
                          scenes: selected.scenes.map((item) =>
                            item.id === updated.id ? updated : item,
                          ),
                        })
                      }
                      onError={setError}
                    />
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
