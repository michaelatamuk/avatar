import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addLiveShowCue,
  createLiveShowProject,
  deleteLiveShowCue,
  deleteLiveShowProject,
  liveShowProjects,
  updateLiveShowProject,
  type LiveShowProject,
} from '../../api/liveShow';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

const KINDS = [
  ['intro', 'Intro'],
  ['segment', 'Segment'],
  ['interview', 'Interview'],
  ['music', 'Music'],
  ['break', 'Break'],
  ['outro', 'Outro'],
];

function clock(seconds: number) {
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function LiveShowStudio() {
  const [projects, setProjects] = useState<LiveShowProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [host, setHost] = useState('');
  const [intro, setIntro] = useState('');
  const [creating, setCreating] = useState(false);
  const [cTitle, setCTitle] = useState('');
  const [cOffset, setCOffset] = useState('0');
  const [cDuration, setCDuration] = useState('300');
  const [cKind, setCKind] = useState('intro');
  const [cOverlay, setCOverlay] = useState('');
  const [cNotes, setCNotes] = useState('');
  const [adding, setAdding] = useState(false);
  const [editingShow, setEditingShow] = useState(false);
  const [eShowTitle, setEShowTitle] = useState('');
  const [eShowHost, setEShowHost] = useState('');
  const [eShowIntro, setEShowIntro] = useState('');
  const [savingShow, setSavingShow] = useState(false);

  useEffect(() => {
    let cancelled = false;
    liveShowProjects()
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

  function replaceProject(updated: LiveShowProject) {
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
      const project = await createLiveShowProject({ title: title.trim(), host, intro });
      setProjects((previous) => [project, ...previous]);
      setSelectedId(project.id);
      setTitle('');
      setHost('');
      setIntro('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteProject(projectId: string) {
    setError(null);
    try {
      await deleteLiveShowProject(projectId);
      const remaining = projects.filter((project) => project.id !== projectId);
      setProjects(remaining);
      if (selectedId === projectId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  function startEditShow() {
    if (!selected) return;
    setEditingShow(true);
    setEShowTitle(selected.title);
    setEShowHost(selected.host);
    setEShowIntro(selected.intro);
  }

  async function handleSaveShow() {
    if (!selected || savingShow) return;
    if (!eShowTitle.trim()) return;
    setSavingShow(true);
    setError(null);
    try {
      const updated = await updateLiveShowProject(selected.id, {
        title: eShowTitle.trim(),
        host: eShowHost,
        intro: eShowIntro,
      });
      replaceProject(updated);
      setEditingShow(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingShow(false);
    }
  }

  async function handleAddCue(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || adding || !cTitle.trim()) return;
    setAdding(true);
    setError(null);
    try {
      const cue = await addLiveShowCue(selected.id, {
        title: cTitle.trim(),
        offsetSeconds: Number(cOffset) || 0,
        durationSeconds: Number(cDuration) || 60,
        kind: cKind,
        overlayText: cOverlay,
        notes: cNotes,
      });
      replaceProject({
        ...selected,
        cues: [...selected.cues, cue].sort((a, b) => a.offset_seconds - b.offset_seconds),
      });
      setCTitle('');
      setCOverlay('');
      setCNotes('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAdding(false);
    }
  }

  async function handleDeleteCue(cueId: string) {
    if (!selected) return;
    setError(null);
    try {
      await deleteLiveShowCue(selected.id, cueId);
      replaceProject({
        ...selected,
        cues: selected.cues
          .filter((cue) => cue.id !== cueId)
          .map((cue, index) => ({ ...cue, order: index + 1 })),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <div className="studio-page mv-studio">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Live Show / Stream Studio</p>
          <h1>Plan a live show rundown</h1>
          <p className="studio-lede">
            Build a timed cue sheet with segments, overlay text and notes, then export a
            self-contained rundown. Live switching and OBS/RTMP control are not applied yet.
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
      {loading && <p className="field-hint">Opening Live Show Studio…</p>}

      <div className="creator-grid mv-grid">
        <section className="creator-card" aria-label="New live show">
          <p className="eyebrow">Step 1</p>
          <h2>Start a show</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Show title</span>
              <input
                value={title}
                maxLength={120}
                placeholder="e.g. Friday Workshop"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Host</span>
              <input value={host} maxLength={120} onChange={(event) => setHost(event.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Short intro</span>
              <textarea rows={2} value={intro} maxLength={1200} onChange={(event) => setIntro(event.target.value)} />
            </label>
            <div className="creator-actions">
              <button type="submit" className="primary-button" disabled={creating || !title.trim()}>
                {creating ? 'Creating locally…' : 'Create show'}
              </button>
            </div>
          </form>
          <p className="eyebrow mv-list-label">Shows</p>
          {projects.length === 0 && !loading ? (
            <p className="field-hint">No shows yet.</p>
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
                    <span>{project.cues.length} cue(s)</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selected && (
            <button type="button" className="text-button" onClick={() => void handleDeleteProject(selected.id)}>
              Delete this show
            </button>
          )}
        </section>

        <section className="creator-card" aria-label="Add show cue">
          <p className="eyebrow">Step 2</p>
          <h2>Add a cue</h2>
          {selected ? (
            <form className="creator-form" onSubmit={(event) => void handleAddCue(event)}>
              <label className="field">
                <span className="field-label">Cue title</span>
                <input value={cTitle} maxLength={120} onChange={(event) => setCTitle(event.target.value)} />
              </label>
              <div className="mv-scene-row">
                <label className="field">
                  <span className="field-label">Offset (s)</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={cOffset}
                    onChange={(event) => setCOffset(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Duration (s)</span>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={cDuration}
                    onChange={(event) => setCDuration(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Kind</span>
                  <select value={cKind} onChange={(event) => setCKind(event.target.value)}>
                    {KINDS.map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="field">
                <span className="field-label">Overlay text</span>
                <input value={cOverlay} maxLength={160} onChange={(event) => setCOverlay(event.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Notes</span>
                <textarea rows={2} value={cNotes} maxLength={1000} onChange={(event) => setCNotes(event.target.value)} />
              </label>
              <div className="creator-actions">
                <button type="submit" className="secondary-button" disabled={adding || !cTitle.trim()}>
                  {adding ? 'Adding…' : 'Add cue'}
                </button>
              </div>
            </form>
          ) : (
            <p className="field-hint">Create or pick a show first.</p>
          )}
          {selected && <p className="creator-note">{selected.note}</p>}
        </section>
      </div>

      {selected && (
        <section className="mv-board" aria-label="Show rundown">
          <div className="mv-board-head">
            <div>
              <p className="eyebrow">Step 3 · Rundown</p>
              <h2>{selected.title}</h2>
              <p className="field-hint">
                {selected.host ? `Host: ${selected.host} · ` : ''}
                {selected.cues.length} cue(s) · {selected.label}
              </p>
            </div>
            <div className="mv-board-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={editingShow}
                onClick={startEditShow}
              >
                Edit show
              </button>
              <a className="primary-button" href={selected.export_url} download>
                Download HTML rundown
              </a>
              <a className="secondary-button" href={selected.json_url} download>
                Download JSON
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=pdf')}
                download
              >
                Download PDF rundown
              </a>
              <a className="text-button" href={selected.page_url} target="_blank" rel="noreferrer">
                Open rundown page
              </a>
            </div>
          </div>
          {editingShow && (
            <div className="creator-form">
              <label className="field">
                <span className="field-label">Show title</span>
                <input
                  value={eShowTitle}
                  maxLength={120}
                  onChange={(event) => setEShowTitle(event.target.value)}
                />
              </label>
              <div className="mv-scene-row">
                <label className="field">
                  <span className="field-label">Host</span>
                  <input
                    value={eShowHost}
                    maxLength={120}
                    onChange={(event) => setEShowHost(event.target.value)}
                  />
                </label>
              </div>
              <label className="field">
                <span className="field-label">Short intro</span>
                <textarea
                  rows={2}
                  value={eShowIntro}
                  maxLength={1200}
                  onChange={(event) => setEShowIntro(event.target.value)}
                />
              </label>
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={savingShow || !eShowTitle.trim()}
                  onClick={() => void handleSaveShow()}
                >
                  {savingShow ? 'Saving...' : 'Save show'}
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={savingShow}
                  onClick={() => setEditingShow(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          {selected.cues.length === 0 ? (
            <p className="field-hint">No cues yet. Add the intro cue above.</p>
          ) : (
            <div className="mv-scene-grid">
              {selected.cues.map((cue) => (
                <article key={cue.id} className="clean-result ad-cue">
                  <div className="mv-scene-head">
                    <strong>
                      {cue.order}. {cue.title}
                    </strong>
                    <span className="imagine-badge">{cue.kind_title}</span>
                  </div>
                  <p className="field-hint">
                    {clock(cue.offset_seconds)} – {clock(cue.offset_seconds + cue.duration_seconds)}
                  </p>
                  {cue.overlay_text && <p className="mv-scene-lyrics">Overlay: {cue.overlay_text}</p>}
                  {cue.notes && <p className="field-hint">{cue.notes}</p>}
                  <div className="creator-actions">
                    <button type="button" className="text-button" onClick={() => void handleDeleteCue(cue.id)}>
                      Remove cue
                    </button>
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
