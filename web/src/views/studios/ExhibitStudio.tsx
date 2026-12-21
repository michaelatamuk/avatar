import { createElement, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addExhibitObject,
  createExhibitProject,
  deleteExhibitObject,
  deleteExhibitProject,
  exhibitProjects,
  renderExhibitNarration,
  renderExhibitObjectSculpt,
  updateExhibitObject,
  updateExhibitProject,
  type ExhibitObject,
  type ExhibitProject,
} from '../../api/exhibit';
import { Avatar3DPanel } from '../tools/Avatar3DPanel';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function ObjectCard({
  projectId,
  object,
  onUpdated,
  onDeleted,
  onError,
}: {
  projectId: string;
  object: ExhibitObject;
  onUpdated: (object: ExhibitObject) => void;
  onDeleted: (objectId: string) => void;
  onError: (message: string) => void;
}) {
  const [title, setTitle] = useState(object.title);
  const [caption, setCaption] = useState(object.caption);
  const [facts, setFacts] = useState(object.facts);
  const [source, setSource] = useState(object.source);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerReady, setViewerReady] = useState(false);

  useEffect(() => {
    if (!viewerOpen || viewerReady) return;
    let cancelled = false;
    import('@google/model-viewer')
      .then(() => {
        if (!cancelled) setViewerReady(true);
      })
      .catch(() => {
        if (!cancelled) onError('The local 3D viewer could not load.');
      });
    return () => {
      cancelled = true;
    };
  }, [viewerOpen, viewerReady, onError]);
  const [busy, setBusy] = useState<'save' | 'approve' | 'narration' | 'sculpt' | 'delete' | null>(null);
  const [sculptMode, setSculptMode] = useState<'turntable' | 'model'>('turntable');

  async function save(nextApproved = object.approved) {
    const saved = await updateExhibitObject(projectId, object.id, {
      title,
      caption,
      facts,
      source,
      approved: nextApproved,
    });
    onUpdated(saved);
  }

  async function run(
    kind: 'save' | 'approve' | 'narration' | 'sculpt' | 'delete',
    action: () => Promise<void>,
  ) {
    if (busy) return;
    setBusy(kind);
    try {
      await action();
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  return (
    <article className="mv-scene-card" data-object={object.id}>
      <div className="mv-scene-frame">
        <img src={object.image_url} alt={`Exhibit object: ${object.title}`} loading="lazy" />
        <span className="mv-scene-index">Object {object.order}</span>
      </div>
      <div className="mv-scene-body">
        <div className="mv-scene-head">
          <strong>{object.approved ? 'Approved' : 'Pending curator approval'}</strong>
          <span className="imagine-badge">{object.approved ? 'On page' : 'Hidden'}</span>
        </div>
        <label className="field">
          <span className="field-label">Object title</span>
          <input value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Caption</span>
          <input
            value={caption}
            maxLength={200}
            placeholder="Short caption shown under the title"
            onChange={(event) => setCaption(event.target.value)}
          />
        </label>
        <label className="field">
          <span className="field-label">Approved facts</span>
          <textarea
            rows={3}
            value={facts}
            maxLength={2000}
            placeholder="Facts the guide may state about this object"
            onChange={(event) => setFacts(event.target.value)}
          />
        </label>
        <label className="field">
          <span className="field-label">Source</span>
          <input
            value={source}
            maxLength={200}
            placeholder="e.g. Village archive, box 2"
            onChange={(event) => setSource(event.target.value)}
          />
        </label>
        <div className="creator-note">{object.note}</div>
        <div className="mv-scene-actions">
          <button
            type="button"
            className="secondary-button"
            disabled={busy !== null}
            onClick={() => void run('save', () => save())}
          >
            {busy === 'save' ? 'Saving…' : 'Save object'}
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={busy !== null}
            onClick={() => void run('approve', () => save(!object.approved))}
          >
            {busy === 'approve'
              ? 'Updating…'
              : object.approved
                ? 'Unapprove'
                : 'Approve for page'}
          </button>
          <button
            type="button"
            className="secondary-button"
            disabled={busy !== null || !facts.trim()}
            onClick={() =>
              void run('narration', async () => onUpdated(await renderExhibitNarration(projectId, object.id)))
            }
          >
            {busy === 'narration' ? 'Synthesizing…' : 'Generate narration'}
          </button>
          <label className="field" style={{ maxWidth: 180 }}>
            <span className="field-label">3D preview mode</span>
            <select
              value={sculptMode}
              onChange={(event) =>
                setSculptMode(event.target.value === 'model' ? 'model' : 'turntable')
              }
            >
              <option value="turntable">Turntable preview</option>
              <option value="model">GLB model</option>
            </select>
          </label>
          <button
            type="button"
            className="secondary-button"
            disabled={busy !== null}
            onClick={() =>
              void run('sculpt', async () =>
                onUpdated(await renderExhibitObjectSculpt(projectId, object.id, sculptMode)),
              )
            }
          >
            {busy === 'sculpt'
              ? 'Rendering 3D…'
              : sculptMode === 'model'
                ? 'Make 3D model (GLB)'
                : 'Make 3D preview'}
          </button>
          <button
            type="button"
            className="text-button"
            disabled={busy !== null}
            onClick={() =>
              void run('delete', async () => {
                await deleteExhibitObject(projectId, object.id);
                onDeleted(object.id);
              })
            }
          >
            {busy === 'delete' ? 'Removing…' : 'Remove'}
          </button>
        </div>
        {object.narration_ready && (
          <div className="clean-result">
            <span className="field-label">Synthetic narration (local TTS)</span>
            <audio
              controls
              src={object.narration_url}
              aria-label={`Narration: ${object.title}`}
            />
            <p className="field-hint">{object.narration_note}</p>
            <a
              className="text-button"
              href={object.narration_url}
              download={`${projectId}-${object.id}-narration.wav`}
            >
              Download narration WAV
            </a>
          </div>
        )}
        {(object.sculpt_ready || object.sculpt_glb_url) && (
          <div className="clean-result">
            <span className="field-label">{object.sculpt_label || '3D preview'}</span>
            {object.sculpt_ready && object.sculpt_preview_url ? (
              <img src={object.sculpt_preview_url} alt="3D preview" loading="lazy" />
            ) : (
              <p className="field-hint">
                {object.sculpt_ready
                  ? '3D preview ready, but no preview image is available.'
                  : '3D model file ready.'}
              </p>
            )}
            {object.sculpt_note && <p className="field-hint">{object.sculpt_note}</p>}
            {object.sculpt_glb_url && (
              <button
                type="button"
                className="secondary-button"
                onClick={() => setViewerOpen((open) => !open)}
              >
                {viewerOpen ? 'Close live 3D viewer' : 'Open live 3D viewer'}
              </button>
            )}
            {object.sculpt_glb_url && viewerOpen && (
              <div className="clean-result" role="region" aria-label="Live 3D viewer">
                {viewerReady ? (
                  createElement('model-viewer', {
                    src: object.sculpt_glb_url,
                    alt: `${object.title} 3D model`,
                    'camera-controls': true,
                    'auto-rotate': true,
                    style: { width: '100%', height: '360px', background: '#111827' },
                  })
                ) : (
                  <p className="field-hint">Loading local 3D viewer...</p>
                )}
                <p className="field-hint">
                  Live WebGL 3D viewer runs locally in this page from the stored GLB; no cloud
                  viewer is called.
                </p>
              </div>
            )}
            {object.sculpt_glb_url && (
              <a
                className="text-button"
                href={object.sculpt_glb_url}
                download={`${projectId}-${object.id}-sculpt.glb`}
              >
                Download GLB
              </a>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export function ExhibitStudio() {
  const [projects, setProjects] = useState<ExhibitProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [intro, setIntro] = useState('');
  const [creating, setCreating] = useState(false);
  const [objTitle, setObjTitle] = useState('');
  const [objCaption, setObjCaption] = useState('');
  const [objFacts, setObjFacts] = useState('');
  const [objSource, setObjSource] = useState('');
  const [objImage, setObjImage] = useState<File | null>(null);
  const [addingObject, setAddingObject] = useState(false);
  const [editingExhibit, setEditingExhibit] = useState(false);
  const [eTitle, setETitle] = useState('');
  const [eIntro, setEIntro] = useState('');
  const [eGuide, setEGuide] = useState('');
  const [savingExhibit, setSavingExhibit] = useState(false);
  const [showAvatar3d, setShowAvatar3d] = useState(false);
  const [objectFilter, setObjectFilter] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    exhibitProjects()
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
  const filteredObjects = useMemo(() => {
    if (!selected) return [];
    const query = objectFilter.trim().toLowerCase();
    if (!query) return selected.objects;
    return selected.objects.filter((object) =>
      [object.title, object.caption, object.facts, object.source]
        .join(' ')
        .toLowerCase()
        .includes(query),
    );
  }, [selected, objectFilter]);
  useEffect(() => {
    setObjectFilter('');
  }, [selectedId]);

  function replaceProject(updated: ExhibitProject) {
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
      const project = await createExhibitProject({ title: title.trim(), intro });
      setProjects((previous) => [project, ...previous]);
      setSelectedId(project.id);
      setTitle('');
      setIntro('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  function startEditExhibit() {
    if (!selected) return;
    setEditingExhibit(true);
    setETitle(selected.title);
    setEIntro(selected.intro);
    setEGuide(selected.guide_name);
  }

  async function handleSaveExhibit() {
    if (!selected || savingExhibit) return;
    if (!eTitle.trim() || !eGuide.trim()) return;
    setSavingExhibit(true);
    setError(null);
    try {
      const updated = await updateExhibitProject(selected.id, {
        title: eTitle.trim(),
        intro: eIntro,
        guideName: eGuide.trim(),
      });
      replaceProject(updated);
      setEditingExhibit(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingExhibit(false);
    }
  }

  async function handleAddObject(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || !objImage || !objTitle.trim() || addingObject) return;
    setAddingObject(true);
    setError(null);
    try {
      const obj = await addExhibitObject(selected.id, {
        image: objImage,
        title: objTitle.trim(),
        caption: objCaption,
        facts: objFacts,
        source: objSource,
      });
      replaceProject({ ...selected, objects: [...selected.objects, obj] });
      setObjTitle('');
      setObjCaption('');
      setObjFacts('');
      setObjSource('');
      setObjImage(null);
      if (fileRef.current) fileRef.current.value = '';
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAddingObject(false);
    }
  }

  async function handleDeleteProject(projectId: string) {
    setError(null);
    try {
      await deleteExhibitProject(projectId);
      const remaining = projects.filter((project) => project.id !== projectId);
      setProjects(remaining);
      if (selectedId === projectId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  function handleObjectUpdated(obj: ExhibitObject) {
    if (!selected) return;
    replaceProject({
      ...selected,
      objects: selected.objects.map((item) => (item.id === obj.id ? obj : item)),
    });
  }

  function handleObjectDeleted(objectId: string) {
    if (!selected) return;
    const objects = selected.objects
      .filter((item) => item.id !== objectId)
      .map((item, index) => ({ ...item, order: index + 1 }));
    replaceProject({ ...selected, objects });
  }

  const approvedCount = selected
    ? selected.objects.filter((obj) => obj.approved).length
    : 0;

  return (
    <div className="studio-page mv-studio">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">3D Exhibit / Diorama Studio</p>
          <h1>Build a small curator-approved exhibit</h1>
          <p className="studio-lede">
            Add object photos with facts and sources, approve what may be published, synthesize
            labelled local guide narration, make a local 2.5D turntable preview (or GLB model when
            a local TripoSR worker is available) and export a self-contained exhibit page.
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
      {loading && <p className="field-hint">Opening Exhibit Studio…</p>}

      <div className="creator-grid mv-grid">
        <section className="creator-card" aria-label="New exhibit">
          <p className="eyebrow">Step 1</p>
          <h2>Create an exhibit</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Exhibit title</span>
              <input
                value={title}
                maxLength={120}
                placeholder="e.g. Lantern Hall"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Short intro</span>
              <textarea
                rows={3}
                value={intro}
                maxLength={1200}
                placeholder="What is this exhibit about?"
                onChange={(event) => setIntro(event.target.value)}
              />
            </label>
            <div className="creator-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={creating || !title.trim()}
              >
                {creating ? 'Creating locally…' : 'Create exhibit'}
              </button>
            </div>
          </form>
          <p className="eyebrow mv-list-label">Exhibits</p>
          {projects.length === 0 && !loading ? (
            <p className="field-hint">No exhibits yet.</p>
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
                    <span>{project.objects.length} object(s)</span>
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
              Delete this exhibit
            </button>
          )}
        </section>

        <section className="creator-card" aria-label="Add exhibit object">
          <p className="eyebrow">Step 2</p>
          <h2>Add an object photo</h2>
          {selected ? (
            <form className="creator-form" onSubmit={(event) => void handleAddObject(event)}>
              <label className="field">
                <span className="field-label">Object photo</span>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => setObjImage(event.target.files?.[0] ?? null)}
                />
              </label>
              <label className="field">
                <span className="field-label">Object title</span>
                <input
                  value={objTitle}
                  maxLength={120}
                  onChange={(event) => setObjTitle(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Caption (optional)</span>
                <input
                  value={objCaption}
                  maxLength={200}
                  placeholder="Short caption shown under the title"
                  onChange={(event) => setObjCaption(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Curator facts</span>
                <textarea
                  rows={3}
                  value={objFacts}
                  maxLength={2000}
                  placeholder="Only approved facts appear on the page."
                  onChange={(event) => setObjFacts(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Source</span>
                <input
                  value={objSource}
                  maxLength={200}
                  placeholder="e.g. Village archive, box 2"
                  onChange={(event) => setObjSource(event.target.value)}
                />
              </label>
              <div className="creator-actions">
                <button
                  type="submit"
                  className="secondary-button"
                  disabled={addingObject || !objImage || !objTitle.trim()}
                >
                  {addingObject ? 'Adding…' : 'Add object'}
                </button>
              </div>
            </form>
          ) : (
            <p className="field-hint">Create or pick an exhibit first.</p>
          )}
          {selected && <p className="creator-note">{selected.note}</p>}
        </section>
      </div>

      {selected && (
        <section className="mv-board" aria-label="Exhibit objects">
          <div className="mv-board-head">
            <div>
              <p className="eyebrow">Step 3 · Curator shelf</p>
              <h2>{selected.title}</h2>
              <p className="field-hint">
                {approvedCount} of {selected.objects.length} object(s) approved for the published
                page · {selected.label}
              </p>
            </div>
            <div className="mv-board-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={editingExhibit}
                onClick={startEditExhibit}
              >
                Edit exhibit
              </button>
              <a
                className="primary-button"
                href={selected.export_url}
                download={`${selected.id}-exhibit.html`}
              >
                Download exhibit HTML
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=pdf')}
                download={`${selected.id}-labels.pdf`}
              >
                Download label sheet PDF
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=json')}
                download={`${selected.id}-exhibit.json`}
              >
                Download exhibit JSON
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=csv')}
                download={`${selected.id}-objects.csv`}
              >
                Download objects CSV
              </a>
              <a className="secondary-button" href={selected.page_url} target="_blank" rel="noreferrer">
                Open published page
              </a>
            </div>
          </div>
          {editingExhibit && (
            <div className="creator-form">
              <label className="field">
                <span className="field-label">Exhibit title</span>
                <input
                  value={eTitle}
                  maxLength={120}
                  onChange={(event) => setETitle(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Short intro</span>
                <textarea
                  rows={2}
                  value={eIntro}
                  maxLength={1200}
                  onChange={(event) => setEIntro(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Guide name</span>
                <input
                  value={eGuide}
                  maxLength={80}
                  onChange={(event) => setEGuide(event.target.value)}
                />
              </label>
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={savingExhibit || !eTitle.trim() || !eGuide.trim()}
                  onClick={() => void handleSaveExhibit()}
                >
                  {savingExhibit ? 'Saving...' : 'Save exhibit'}
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={savingExhibit}
                  onClick={() => setEditingExhibit(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          {selected.objects.length > 0 && (
            <label className="field" style={{ maxWidth: 320 }}>
              <span className="field-label">Filter objects</span>
              <input
                type="search"
                value={objectFilter}
                placeholder="Title, caption, facts or source"
                onChange={(event) => setObjectFilter(event.target.value)}
              />
            </label>
          )}
          {selected.objects.length === 0 ? (
            <p className="field-hint">No objects yet. Add a photo to start the exhibit.</p>
          ) : filteredObjects.length === 0 ? (
            <p className="field-hint">No objects match this filter.</p>
          ) : (
            <div className="mv-scene-grid">
              {filteredObjects.map((obj) => (
                <ObjectCard
                  key={obj.id}
                  projectId={selected.id}
                  object={obj}
                  onUpdated={handleObjectUpdated}
                  onDeleted={handleObjectDeleted}
                  onError={setError}
                />
              ))}
            </div>
          )}
        </section>
      )}

      <details
        className="creator-card exhibit-avatar3d-card"
        aria-label="Avatar 3D"
        onToggle={(event) => setShowAvatar3d(event.currentTarget.open)}
      >
        <summary>
          <strong>Create a 3D avatar from a portrait (needs local sculpt worker)</strong>
        </summary>
        {showAvatar3d && <Avatar3DPanel compact />}
      </details>
    </div>
  );
}
