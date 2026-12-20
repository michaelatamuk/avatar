import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addStoryboardPanel,
  createStoryboardProject,
  deleteStoryboardPanel,
  deleteStoryboardProject,
  generateStoryboardPanelImage,
  renderStoryboardPanelNarration,
  storyboardExportUrl,
  storyboardInfo,
  storyboardProjects,
  updateStoryboardPanel,
  updateStoryboardProject,
  type StoryboardInfo,
  type StoryboardPanel,
  type StoryboardProject,
} from '../../api/storyboard';
import { usePersonasOptional } from '../../state/PersonasProvider';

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
const FALLBACK_DURATIONS = [2, 3, 4, 5, 6, 8, 10, 12];

function PanelCard({
  projectId,
  panel,
  durations,
  active,
  onUpdated,
  onDeleted,
  onError,
}: {
  projectId: string;
  panel: StoryboardPanel;
  durations: number[];
  active?: boolean;
  onUpdated: (panel: StoryboardPanel) => void;
  onDeleted: (panelId: string) => void;
  onError: (message: string) => void;
}) {
  const [prompt, setPrompt] = useState(panel.prompt);
  const [speaker, setSpeaker] = useState(panel.speaker);
  const [dialogue, setDialogue] = useState(panel.dialogue);
  const [duration, setDuration] = useState(panel.duration);
  const [busy, setBusy] = useState<'save' | 'image' | 'delete' | 'narration' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function save(): Promise<StoryboardPanel> {
    const saved = await updateStoryboardPanel(projectId, panel.id, {
      prompt,
      speaker,
      dialogue,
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
      setNotice('Panel saved.');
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
      const generated = await generateStoryboardPanelImage(projectId, panel.id);
      onUpdated(generated);
      setNotice(
        generated.image_generator === 'worker-model'
          ? 'Panel image made locally by the worker image model.'
          : 'Panel image made locally with the built-in demo renderer.',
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
      await deleteStoryboardPanel(projectId, panel.id);
      onDeleted(panel.id);
    } catch (caught) {
      onError(errorMessage(caught));
      setBusy(null);
    }
  }

  async function handleNarrate() {
    if (busy) return;
    setBusy('narration');
    setNotice(null);
    try {
      const updated = await renderStoryboardPanelNarration(projectId, panel.id);
      onUpdated(updated);
      setNotice(updated.narration_note || 'Panel narration ready.');
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  const narrationSrc =
    panel.narration_ready && panel.narration_url
      ? `${panel.narration_url}?t=${panel.narration_bytes || Date.now()}`
      : null;

  return (
    <article
      className={`mv-scene-card ${active ? 'is-active' : ''}`.trim()}
      data-panel={panel.id}
    >
      <div className="mv-scene-frame">
        {panel.image_url ? (
          <img src={panel.image_url} alt={`Panel ${panel.order} artwork`} loading="lazy" />
        ) : (
          <span className="mv-scene-placeholder">No panel image yet</span>
        )}
        <span className="mv-scene-index">Panel {panel.order}</span>
      </div>
      <div className="mv-scene-body">
        <div className="mv-scene-head">
          <strong>{panel.speaker || `Panel ${panel.order}`}</strong>
          {panel.image_url && (
            <span className="imagine-badge">
              {panel.image_generator === 'worker-model' ? 'Local image model' : 'Local demo'}
            </span>
          )}
        </div>
        <label className="field">
          <span className="field-label">Panel prompt</span>
          <textarea
            rows={2}
            value={prompt}
            maxLength={400}
            onChange={(event) => setPrompt(event.target.value)}
          />
        </label>
        <div className="mv-scene-row">
          <label className="field">
            <span className="field-label">Speaker</span>
            <input
              type="text"
              value={speaker}
              maxLength={60}
              placeholder="optional"
              onChange={(event) => setSpeaker(event.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">Seconds</span>
            <select
              value={duration}
              onChange={(event) => setDuration(Number(event.target.value) || 3)}
            >
              {durations.map((value) => (
                <option key={value} value={value}>
                  {value}s
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span className="field-label">Dialogue or caption</span>
          <textarea
            rows={2}
            value={dialogue}
            maxLength={400}
            placeholder="optional spoken line or caption"
            onChange={(event) => setDialogue(event.target.value)}
          />
        </label>
        <div className="mv-scene-actions">
          <button
            type="button"
            className="primary-button"
            disabled={busy !== null}
            onClick={() => void handleGenerate()}
          >
            {busy === 'image'
              ? 'Making image…'
              : panel.image_url
                ? 'Regenerate image'
                : 'Generate image'}
          </button>
          <button
            type="button"
            className="secondary-button"
            disabled={busy !== null}
            onClick={() => void handleSave()}
          >
            {busy === 'save' ? 'Saving…' : 'Save panel'}
          </button>
          <button
            type="button"
            className="secondary-button"
            disabled={busy !== null}
            onClick={() => void handleNarrate()}
          >
            {busy === 'narration' ? 'Narrating…' : 'Narrate panel'}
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
        {narrationSrc && (
          <div className="field">
            <span className="field-label">Synthetic narration</span>
            <audio controls src={narrationSrc} />
          </div>
        )}
        {panel.narration_ready && panel.narration_note && panel.narration_note !== notice && (
          <p className="field-hint">{panel.narration_note}</p>
        )}
        {notice && <p className="field-hint">{notice}</p>}
      </div>
    </article>
  );
}

export function StoryboardStudio() {
  const personas = usePersonasOptional()?.personas ?? [];
  const [info, setInfo] = useState<StoryboardInfo | null>(null);
  const [projects, setProjects] = useState<StoryboardProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [script, setScript] = useState('');
  const [style, setStyle] = useState('cinematic');
  const [personaId, setPersonaId] = useState('');
  const [creating, setCreating] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editingBoard, setEditingBoard] = useState(false);
  const [eTitle, setETitle] = useState('');
  const [eScript, setEScript] = useState('');
  const [eStyle, setEStyle] = useState('cinematic');
  const [ePersona, setEPersona] = useState('');
  const [savingBoard, setSavingBoard] = useState(false);
  const [copiedShots, setCopiedShots] = useState(false);
  const [panelFilter, setPanelFilter] = useState('');
  const [animaticIndex, setAnimaticIndex] = useState<number | null>(null);
  const animaticAudioRef = useRef<HTMLAudioElement | null>(null);
  const animaticTimerRef = useRef<number | null>(null);
  const animaticTokenRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([storyboardInfo().catch(() => null), storyboardProjects()])
      .then(([infoData, projectData]) => {
        if (cancelled) return;
        setInfo(infoData);
        if (infoData?.styles?.[0]?.id) setStyle(infoData.styles[0].id);
        setProjects(projectData.projects);
        setSelectedId((current) => current ?? projectData.projects[0]?.id ?? null);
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

  const styles = info?.styles?.length ? info.styles : FALLBACK_STYLES;
  const durations = info?.durations?.length ? info.durations : FALLBACK_DURATIONS;
  const selected = useMemo(
    () => projects.find((project) => project.id === selectedId) ?? null,
    [projects, selectedId],
  );
  const filteredPanels = useMemo(() => {
    if (!selected) return [];
    const query = panelFilter.trim().toLowerCase();
    if (!query) return selected.panels;
    return selected.panels.filter((panel) =>
      [panel.speaker, panel.dialogue, panel.prompt].join(' ').toLowerCase().includes(query),
    );
  }, [selected, panelFilter]);
  useEffect(() => {
    setCopiedShots(false);
  }, [selected?.id, selected?.panels, selected?.title, selected?.style]);
  useEffect(() => {
    setPanelFilter('');
  }, [selectedId]);

  function haltAnimatic() {
    animaticTokenRef.current += 1;
    if (animaticTimerRef.current !== null) {
      window.clearTimeout(animaticTimerRef.current);
      animaticTimerRef.current = null;
    }
    const audio = animaticAudioRef.current;
    animaticAudioRef.current = null;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      try {
        audio.pause();
      } catch {
        // Ignore media cleanup failures.
      }
    }
  }

  function stopAnimatic() {
    haltAnimatic();
    setAnimaticIndex(null);
  }

  function playAnimaticFrom(panels: StoryboardPanel[], index: number, token: number) {
    if (token !== animaticTokenRef.current) return;
    if (index >= panels.length) {
      animaticAudioRef.current = null;
      setAnimaticIndex(null);
      return;
    }
    setAnimaticIndex(index);
    const panel = panels[index];
    const advance = () => {
      if (token !== animaticTokenRef.current) return;
      if (animaticTimerRef.current !== null) {
        window.clearTimeout(animaticTimerRef.current);
      }
      animaticTimerRef.current = window.setTimeout(() => {
        animaticTimerRef.current = null;
        playAnimaticFrom(panels, index + 1, token);
      }, 0);
    };
    const scheduleTimedFallback = () => {
      if (token !== animaticTokenRef.current) return;
      const delaySeconds = panel.duration > 0 ? panel.duration : 3;
      animaticTimerRef.current = window.setTimeout(() => {
        animaticTimerRef.current = null;
        playAnimaticFrom(panels, index + 1, token);
      }, delaySeconds * 1000);
    };
    if (panel.narration_ready && panel.narration_url && typeof Audio !== 'undefined') {
      const audio = new Audio(
        `${panel.narration_url}?t=${panel.narration_bytes || Date.now()}`,
      );
      animaticAudioRef.current = audio;
      let settled = false;
      const fallback = () => {
        if (settled) return;
        settled = true;
        if (animaticAudioRef.current === audio) animaticAudioRef.current = null;
        scheduleTimedFallback();
      };
      audio.onended = () => {
        if (settled) return;
        settled = true;
        if (animaticAudioRef.current === audio) animaticAudioRef.current = null;
        advance();
      };
      audio.onerror = fallback;
      try {
        const started = audio.play();
        if (started && typeof started.catch === 'function') {
          started.catch(fallback);
        }
      } catch {
        fallback();
      }
    } else {
      scheduleTimedFallback();
    }
  }

  function startAnimatic() {
    if (!selected || selected.panels.length === 0) return;
    stopAnimatic();
    const token = animaticTokenRef.current;
    const panels = [...selected.panels].sort((a, b) => a.order - b.order);
    playAnimaticFrom(panels, 0, token);
  }

  useEffect(() => {
    return () => {
      haltAnimatic();
    };
  }, []);

  useEffect(() => {
    stopAnimatic();
  }, [selectedId]);

  function buildShotList(): string {
    if (!selected) return '';
    const lines = [`${selected.title} - shot list`, `Style: ${selected.style}`];
    if (selected.panels.length === 0) {
      lines.push('', 'No panels yet.');
      return lines.join('\n');
    }
    selected.panels.forEach((panel) => {
      lines.push('', `${panel.order}. Panel ${panel.order} (${panel.duration}s)`);
      if (panel.speaker.trim() || panel.dialogue.trim()) {
        lines.push(
          `${panel.speaker.trim() || 'Narrator'}: ${panel.dialogue.trim() || '(no dialogue)'}`,
        );
      }
      if (panel.prompt.trim()) {
        lines.push(`Image prompt: ${panel.prompt.trim()}`);
      }
    });
    return lines.join('\n');
  }

  async function handleCopyShotList() {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(buildShotList());
      setCopiedShots(true);
    } catch {
      setError('Could not copy the shot list to the clipboard.');
    }
  }

  function replaceProject(updated: StoryboardProject) {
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
      const project = await createStoryboardProject({
        title: cleaned,
        script,
        style,
        personaId,
      });
      setProjects((previous) => [project, ...previous]);
      setSelectedId(project.id);
      setTitle('');
      setScript('');
      setPersonaId('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteProject(projectId: string) {
    setError(null);
    try {
      await deleteStoryboardProject(projectId);
      const remaining = projects.filter((project) => project.id !== projectId);
      setProjects(remaining);
      if (selectedId === projectId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  function startEditBoard() {
    if (!selected) return;
    setEditingBoard(true);
    setETitle(selected.title);
    setEScript(selected.script);
    setEStyle(selected.style);
    setEPersona(selected.persona_id);
  }

  async function handleSaveBoard() {
    if (!selected || savingBoard) return;
    if (!eTitle.trim()) return;
    setSavingBoard(true);
    setError(null);
    try {
      const updated = await updateStoryboardProject(selected.id, {
        title: eTitle.trim(),
        script: eScript,
        style: eStyle,
        personaId: ePersona,
      });
      replaceProject(updated);
      setEditingBoard(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingBoard(false);
    }
  }

  async function handleAddPanel() {
    if (!selected || adding) return;
    setAdding(true);
    setError(null);
    try {
      const panel = await addStoryboardPanel(selected.id, {
        prompt: `${selected.title}: panel ${selected.panels.length + 1}`,
        duration: 3,
      });
      replaceProject({ ...selected, panels: [...selected.panels, panel] });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAdding(false);
    }
  }

  function handlePanelUpdated(updated: StoryboardPanel) {
    if (!selected) return;
    replaceProject({
      ...selected,
      panels: selected.panels.map((panel) => (panel.id === updated.id ? updated : panel)),
    });
  }

  function handlePanelDeleted(panelId: string) {
    if (!selected) return;
    const remaining = selected.panels
      .filter((panel) => panel.id !== panelId)
      .map((panel, index) => ({ ...panel, order: index + 1 }));
    replaceProject({ ...selected, panels: remaining });
    stopAnimatic();
  }

  const animaticPanels = selected
    ? [...selected.panels].sort((a, b) => a.order - b.order)
    : [];
  const activePanelId =
    animaticIndex !== null && animaticIndex < animaticPanels.length
      ? animaticPanels[animaticIndex].id
      : null;

  return (
    <div className="studio-page mv-studio">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Storyboard / Animatic Studio</p>
          <h1>Turn a script into a storyboard</h1>
          <p className="studio-lede">
            Paste a script or scene beats, break it into panels, describe each shot and let the
            local image model or built-in demo renderer draw it. Export a self-contained HTML or
            PDF storyboard.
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
      {loading && <p className="field-hint">Opening Storyboard Studio…</p>}

      <div className="creator-grid mv-grid">
        <section className="creator-card" aria-label="New storyboard project">
          <p className="eyebrow">Step 1</p>
          <h2>Break down the script</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Project title</span>
              <input
                type="text"
                value={title}
                maxLength={120}
                placeholder="e.g. The Lantern Road"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Default panel style</span>
              <select value={style} onChange={(event) => setStyle(event.target.value)}>
                {styles.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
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
              <span className="field-label">Script or scene beats (one per line)</span>
              <textarea
                rows={6}
                value={script}
                maxLength={6000}
                placeholder={'Mara: The road is not safe tonight.\nWide shot of the foggy gate.\nCaptain Orin: Then we leave at dawn.'}
                onChange={(event) => setScript(event.target.value)}
              />
              <span className="field-hint">
                Lines like Name: line become speaker + dialogue; plain lines become scene prompts.
                Leave blank for a three-panel outline (up to 12 panels).
              </span>
            </label>
            {info?.note && <p className="creator-note">{info.note}</p>}
            <div className="creator-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={creating || !title.trim()}
              >
                {creating ? 'Planning locally…' : 'Create storyboard'}
              </button>
            </div>
          </form>
        </section>

        <section className="creator-card" aria-label="Storyboard projects">
          <p className="eyebrow">Projects</p>
          <h2>Your storyboards</h2>
          {projects.length === 0 && !loading ? (
            <p className="field-hint">No storyboards yet. Start one on the left.</p>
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
                      {project.panels.length} panel{project.panels.length === 1 ? '' : 's'} ·{' '}
                      {project.style}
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
              Delete this storyboard
            </button>
          )}
        </section>
      </div>

      {selected && (
        <section className="mv-board" aria-label="Storyboard panels">
          <div className="mv-board-head">
            <div>
              <p className="eyebrow">Step 2 · Storyboard</p>
              <h2>{selected.title}</h2>
              <p className="field-hint">
                {selected.panels.length} panel{selected.panels.length === 1 ? '' : 's'} ·{' '}
                {selected.label} · local-only
              </p>
            </div>
            <div className="mv-board-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={editingBoard}
                onClick={startEditBoard}
              >
                Edit storyboard
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={adding || selected.panels.length >= 12}
                onClick={() => void handleAddPanel()}
              >
                {adding ? 'Adding…' : 'Add panel'}
              </button>
              <a
                className="primary-button"
                href={storyboardExportUrl(selected.id, 'html')}
                download={`${selected.id}-storyboard.html`}
              >
                Export HTML
              </a>
              <a
                className="secondary-button"
                href={storyboardExportUrl(selected.id, 'pdf')}
                download={`${selected.id}-storyboard.pdf`}
              >
                Export PDF
              </a>
              <a
                className="secondary-button"
                href={storyboardExportUrl(selected.id, 'json')}
                download={`${selected.id}-storyboard.json`}
              >
                Export JSON
              </a>
              <a
                className="secondary-button"
                href={storyboardExportUrl(selected.id, 'csv')}
                download={`${selected.id}-panels.csv`}
              >
                Export CSV
              </a>
              <button
                type="button"
                className="secondary-button"
                disabled={selected.panels.length === 0}
                onClick={() => void handleCopyShotList()}
              >
                {copiedShots ? 'Shot list copied' : 'Copy shot list'}
              </button>
            </div>
          </div>
          {editingBoard && (
            <div className="creator-form">
              <label className="field">
                <span className="field-label">Project title</span>
                <input
                  value={eTitle}
                  maxLength={120}
                  onChange={(event) => setETitle(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Default panel style</span>
                <select value={eStyle} onChange={(event) => setEStyle(event.target.value)}>
                  {styles.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </label>
              {personas.length > 0 && (
                <label className="field">
                  <span className="field-label">Performer persona (optional)</span>
                  <select
                    value={ePersona}
                    onChange={(event) => setEPersona(event.target.value)}
                  >
                    <option value="">No persona reference</option>
                    {personas.map((persona) => (
                      <option key={persona.id} value={persona.id}>
                        {persona.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="field">
                <span className="field-label">Script or scene beats</span>
                <textarea
                  rows={4}
                  value={eScript}
                  maxLength={6000}
                  onChange={(event) => setEScript(event.target.value)}
                />
              </label>
              <p className="field-hint">
                Existing panels stay as they are; the script is kept for reference and future projects.
              </p>
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={savingBoard || !eTitle.trim()}
                  onClick={() => void handleSaveBoard()}
                >
                  {savingBoard ? 'Saving...' : 'Save storyboard'}
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={savingBoard}
                  onClick={() => setEditingBoard(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          <p className="creator-note">{selected.note}</p>

          {selected.panels.length > 0 && (
            <div className="mv-scene-actions" role="group" aria-label="Voiced animatic">
              {animaticIndex === null ? (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={startAnimatic}
                >
                  Play voiced animatic
                </button>
              ) : (
                <>
                  <button type="button" className="secondary-button" onClick={stopAnimatic}>
                    Stop
                  </button>
                  <span className="field-hint">
                    Panel {animaticIndex + 1} of {animaticPanels.length}
                  </span>
                </>
              )}
              {selected.panels.every((panel) => !panel.narration_ready) && (
                <span className="field-hint">
                  No narrated panels yet — playback falls back to each panel duration.
                </span>
              )}
            </div>
          )}

          {selected.panels.length > 0 && (
            <label className="field" style={{ maxWidth: 320 }}>
              <span className="field-label">Filter panels</span>
              <input
                type="search"
                value={panelFilter}
                placeholder="Speaker, dialogue or prompt"
                onChange={(event) => setPanelFilter(event.target.value)}
              />
            </label>
          )}
          {selected.panels.length === 0 ? (
            <p className="field-hint">This storyboard has no panels. Add one to start.</p>
          ) : filteredPanels.length === 0 ? (
            <p className="field-hint">No panels match this filter.</p>
          ) : (
            <div className="mv-scene-grid">
              {filteredPanels.map((panel) => (
                <PanelCard
                  key={panel.id}
                  projectId={selected.id}
                  panel={panel}
                  durations={durations}
                  active={panel.id === activePanelId}
                  onUpdated={handlePanelUpdated}
                  onDeleted={handlePanelDeleted}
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
