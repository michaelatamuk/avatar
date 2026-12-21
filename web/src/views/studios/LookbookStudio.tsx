import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addLookbookLook,
  createLookbookProject,
  cutoutLookbookLook,
  deleteLookbookLook,
  deleteLookbookProject,
  generateLookbookImage,
  lookbookProjects,
  scanLookbookProject,
  tryonLookbookLook,
  updateLookbookLook,
  updateLookbookProject,
  type LookbookLook,
  type LookbookProject,
} from '../../api/lookbook';
import { RelightPanel } from '../tools/RelightPanel';
import { VectorPanel } from '../tools/VectorPanel';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

const STYLES = [
  { id: 'cinematic', title: 'Cinematic' },
  { id: 'poster', title: 'Poster' },
  { id: 'watercolor', title: 'Watercolor' },
  { id: 'neon', title: 'Neon' },
  { id: 'portrait', title: 'Portrait' },
];

export function LookbookStudio() {
  const [projects, setProjects] = useState<LookbookProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [season, setSeason] = useState('');
  const [style, setStyle] = useState('cinematic');
  const [creating, setCreating] = useState(false);
  const [lTitle, setLTitle] = useState('');
  const [lPieces, setLPieces] = useState('');
  const [lPrompt, setLPrompt] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [editingBook, setEditingBook] = useState(false);
  const [bTitle, setBTitle] = useState('');
  const [bSeason, setBSeason] = useState('');
  const [bIntro, setBIntro] = useState('');
  const [bStyle, setBStyle] = useState('cinematic');
  const [savingBook, setSavingBook] = useState(false);
  const [editingLookId, setEditingLookId] = useState<string | null>(null);
  const [lEditTitle, setLEditTitle] = useState('');
  const [lEditCaption, setLEditCaption] = useState('');
  const [lEditPieces, setLEditPieces] = useState('');
  const [lEditPrompt, setLEditPrompt] = useState('');
  const [savingLook, setSavingLook] = useState(false);
  const [copiedBook, setCopiedBook] = useState(false);
  const [lookFilter, setLookFilter] = useState('');
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [scanReplace, setScanReplace] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [tryonGarment, setTryonGarment] = useState<Record<string, File | null>>({});
  const [tryonPerson, setTryonPerson] = useState<Record<string, File | null>>({});
  const [tryonBusy, setTryonBusy] = useState<string | null>(null);
  const [tryonErrors, setTryonErrors] = useState<Record<string, string>>({});
  const [showVectorTool, setShowVectorTool] = useState(false);
  const [showRelightTool, setShowRelightTool] = useState(false);

  useEffect(() => {
    let cancelled = false;
    lookbookProjects()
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
  const filteredLooks = useMemo(() => {
    if (!selected) return [];
    const query = lookFilter.trim().toLowerCase();
    if (!query) return selected.looks;
    return selected.looks.filter((look) =>
      [look.title, look.caption, look.pieces, look.prompt]
        .join(' ')
        .toLowerCase()
        .includes(query),
    );
  }, [selected, lookFilter]);
  useEffect(() => {
    setCopiedBook(false);
  }, [selected?.id, selected?.looks, selected?.title, selected?.season]);
  useEffect(() => {
    setLookFilter('');
  }, [selectedId]);

  function buildLookbookText(): string {
    if (!selected) return '';
    const lines = [`${selected.title} - lookbook`];
    if (selected.season.trim()) lines.push(`Season: ${selected.season.trim()}`);
    if (selected.intro.trim()) lines.push('', selected.intro.trim());
    if (selected.looks.length === 0) {
      lines.push('', 'No looks yet.');
      return lines.join('\n');
    }
    selected.looks.forEach((look) => {
      lines.push('', `${look.order}. ${look.title}`);
      if (look.pieces.trim()) lines.push(`Pieces: ${look.pieces.trim()}`);
      if (look.caption.trim()) lines.push(`Caption: ${look.caption.trim()}`);
    });
    return lines.join('\n');
  }

  async function handleCopyLookbook() {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(buildLookbookText());
      setCopiedBook(true);
    } catch {
      setError('Could not copy the lookbook text to the clipboard.');
    }
  }

  function replaceProject(updated: LookbookProject) {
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
      const project = await createLookbookProject({ title: title.trim(), season, style });
      setProjects((previous) => [project, ...previous]);
      setSelectedId(project.id);
      setTitle('');
      setSeason('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteProject(projectId: string) {
    setError(null);
    try {
      await deleteLookbookProject(projectId);
      const remaining = projects.filter((project) => project.id !== projectId);
      setProjects(remaining);
      if (selectedId === projectId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  function startEditBook() {
    if (!selected) return;
    setEditingBook(true);
    setBTitle(selected.title);
    setBSeason(selected.season);
    setBIntro(selected.intro);
    setBStyle(selected.style);
  }

  async function handleSaveBook() {
    if (!selected || savingBook) return;
    if (!bTitle.trim()) return;
    setSavingBook(true);
    setError(null);
    try {
      const updated = await updateLookbookProject(selected.id, {
        title: bTitle.trim(),
        season: bSeason,
        intro: bIntro,
        style: bStyle,
      });
      replaceProject(updated);
      setEditingBook(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingBook(false);
    }
  }

  async function handleScan() {
    if (!selected || !scanFile || scanning) return;
    setScanning(true);
    setError(null);
    try {
      const updated = await scanLookbookProject(selected.id, scanFile, scanReplace);
      replaceProject(updated);
      setScanFile(null);
      setScanReplace(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setScanning(false);
    }
  }

  async function handleAddLook(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || adding || !lTitle.trim()) return;
    setAdding(true);
    setError(null);
    try {
      const look = await addLookbookLook(selected.id, {
        title: lTitle.trim(),
        pieces: lPieces,
        prompt: lPrompt,
      });
      replaceProject({ ...selected, looks: [...selected.looks, look] });
      setLTitle('');
      setLPieces('');
      setLPrompt('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAdding(false);
    }
  }

  function startEditLook(look: LookbookLook) {
    setEditingLookId(look.id);
    setLEditTitle(look.title);
    setLEditCaption(look.caption);
    setLEditPieces(look.pieces);
    setLEditPrompt(look.prompt);
  }

  async function handleSaveLook(lookId: string) {
    if (!selected || savingLook) return;
    if (!lEditTitle.trim() || !lEditPrompt.trim()) return;
    setSavingLook(true);
    setError(null);
    try {
      const updated = await updateLookbookLook(selected.id, lookId, {
        title: lEditTitle.trim(),
        caption: lEditCaption,
        pieces: lEditPieces,
        prompt: lEditPrompt.trim(),
      });
      replaceProject({
        ...selected,
        looks: selected.looks.map((item) => (item.id === lookId ? updated : item)),
      });
      setEditingLookId(null);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingLook(false);
    }
  }

  async function handleGenerate(lookId: string) {
    if (!selected || busy) return;
    setBusy(lookId);
    setError(null);
    try {
      const look = await generateLookbookImage(selected.id, lookId);
      replaceProject({
        ...selected,
        looks: selected.looks.map((item) => (item.id === lookId ? look : item)),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  async function handleCutout(lookId: string) {
    if (!selected || busy) return;
    setBusy(lookId);
    setError(null);
    try {
      const look = await cutoutLookbookLook(selected.id, lookId);
      replaceProject({
        ...selected,
        looks: selected.looks.map((item) => (item.id === lookId ? look : item)),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  async function handleTryon(lookId: string) {
    if (!selected || tryonBusy) return;
    const garment = tryonGarment[lookId];
    if (!garment) {
      setTryonErrors((previous) => ({
        ...previous,
        [lookId]: 'Choose a garment image before trying on.',
      }));
      return;
    }
    setTryonBusy(lookId);
    setTryonErrors((previous) => ({ ...previous, [lookId]: '' }));
    try {
      const look = await tryonLookbookLook(
        selected.id,
        lookId,
        garment,
        tryonPerson[lookId] ?? null,
      );
      replaceProject({
        ...selected,
        looks: selected.looks.map((item) => (item.id === lookId ? look : item)),
      });
    } catch (caught) {
      setTryonErrors((previous) => ({ ...previous, [lookId]: errorMessage(caught) }));
    } finally {
      setTryonBusy(null);
    }
  }

  async function handleDeleteLook(lookId: string) {
    if (!selected || busy) return;
    setBusy(lookId);
    setError(null);
    try {
      await deleteLookbookLook(selected.id, lookId);
      replaceProject({
        ...selected,
        looks: selected.looks
          .filter((item) => item.id !== lookId)
          .map((item, index) => ({ ...item, order: index + 1 })),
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
          <p className="eyebrow">Fashion / Lookbook Studio</p>
          <h1>Build an editorial lookbook</h1>
          <p className="studio-lede">
            Plan looks with garment notes and illustration prompts, generate local look artwork
            labelled AI-generated and export a self-contained HTML lookbook. Garment try-on is not
            applied yet.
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
      {loading && <p className="field-hint">Opening Lookbook Studio…</p>}

      <div className="creator-grid mv-grid">
        <section className="creator-card" aria-label="New lookbook">
          <p className="eyebrow">Step 1</p>
          <h2>Start a collection</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Collection title</span>
              <input
                value={title}
                maxLength={120}
                placeholder="e.g. Autumn Notes"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <div className="mv-scene-row">
              <label className="field">
                <span className="field-label">Season</span>
                <input
                  value={season}
                  maxLength={80}
                  placeholder="e.g. FW 2026"
                  onChange={(event) => setSeason(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Illustration style</span>
                <select value={style} onChange={(event) => setStyle(event.target.value)}>
                  {STYLES.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="creator-actions">
              <button type="submit" className="primary-button" disabled={creating || !title.trim()}>
                {creating ? 'Creating locally…' : 'Create lookbook'}
              </button>
            </div>
          </form>
          <p className="eyebrow mv-list-label">Lookbooks</p>
          {projects.length === 0 && !loading ? (
            <p className="field-hint">No lookbooks yet.</p>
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
                      {project.season || 'No season'} · {project.looks.length} look(s)
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selected && (
            <button type="button" className="text-button" onClick={() => void handleDeleteProject(selected.id)}>
              Delete this lookbook
            </button>
          )}
        </section>

        <section className="creator-card" aria-label="Add look">
          <p className="eyebrow">Step 2</p>
          <h2>Add a look</h2>
          {selected ? (
            <form className="creator-form" onSubmit={(event) => void handleAddLook(event)}>
              <label className="field">
                <span className="field-label">Look title</span>
                <input
                  value={lTitle}
                  maxLength={120}
                  placeholder="e.g. Coat and scarf"
                  onChange={(event) => setLTitle(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Garments (pieces)</span>
                <input
                  value={lPieces}
                  maxLength={300}
                  placeholder="wool coat, cashmere scarf, leather boots"
                  onChange={(event) => setLPieces(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Illustration prompt</span>
                <textarea
                  rows={3}
                  value={lPrompt}
                  maxLength={400}
                  placeholder="Describe the look illustration"
                  onChange={(event) => setLPrompt(event.target.value)}
                />
              </label>
              <div className="creator-actions">
                <button type="submit" className="secondary-button" disabled={adding || !lTitle.trim()}>
                  {adding ? 'Adding…' : 'Add look'}
                </button>
              </div>
            </form>
          ) : (
            <p className="field-hint">Create or pick a lookbook first.</p>
          )}
          {selected && (
            <div className="creator-form">
              <h3>Scan a document</h3>
              <label className="field">
                <span className="field-label">Lookbook document</span>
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
                Replace the existing intro with scanned text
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
                <div className="clean-result" aria-label="Lookbook scan preview">
                  <p className="field-hint">
                    Scanned {selected.scan.filename}: {selected.scan.chars} chars -{' '}
                    {selected.scan.words} words.{' '}
                    {selected.scan.updated_intro
                      ? 'Updated the intro.'
                      : 'Kept the existing intro.'}{' '}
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

      <details
        className="creator-card lookbook-vector-card"
        aria-label="Vector badge"
        onToggle={(event) => setShowVectorTool(event.currentTarget.open)}
      >
        <summary>
          <strong>Make a vector badge/icon</strong>
        </summary>
        {showVectorTool && <VectorPanel compact />}
      </details>

      <details
        className="creator-card lookbook-relight-card"
        aria-label="Relight a photo"
        onToggle={(event) => setShowRelightTool(event.currentTarget.open)}
      >
        <summary>
          <strong>Relight a look image</strong>
        </summary>
        {showRelightTool && <RelightPanel compact />}
      </details>

      {selected && (
        <section className="mv-board" aria-label="Lookbook looks">
          <div className="mv-board-head">
            <div>
              <p className="eyebrow">Step 3 · Looks</p>
              <h2>{selected.title}</h2>
              <p className="field-hint">
                {selected.season || 'No season'} · {selected.looks.length} look(s) · {selected.label}
              </p>
            </div>
            <div className="mv-board-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={editingBook}
                onClick={startEditBook}
              >
                Edit lookbook
              </button>
              <a className="primary-button" href={selected.export_url} download={`${selected.id}-lookbook.html`}>
                Download lookbook HTML
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=pdf')}
                download={`${selected.id}-lookbook.pdf`}
              >
                Download PDF lookbook
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=json')}
                download={`${selected.id}-lookbook.json`}
              >
                Download lookbook JSON
              </a>
              <button
                type="button"
                className="secondary-button"
                onClick={() => void handleCopyLookbook()}
              >
                {copiedBook ? 'Lookbook copied' : 'Copy lookbook text'}
              </button>
              <a className="secondary-button" href={selected.page_url} target="_blank" rel="noreferrer">
                Open lookbook page
              </a>
            </div>
          </div>
          {editingBook && (
            <div className="creator-form">
              <label className="field">
                <span className="field-label">Collection title</span>
                <input
                  value={bTitle}
                  maxLength={120}
                  onChange={(event) => setBTitle(event.target.value)}
                />
              </label>
              <div className="mv-scene-row">
                <label className="field">
                  <span className="field-label">Season</span>
                  <input
                    value={bSeason}
                    maxLength={80}
                    onChange={(event) => setBSeason(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Illustration style</span>
                  <select value={bStyle} onChange={(event) => setBStyle(event.target.value)}>
                    {STYLES.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="field">
                <span className="field-label">Short intro</span>
                <textarea
                  rows={2}
                  value={bIntro}
                  maxLength={1200}
                  onChange={(event) => setBIntro(event.target.value)}
                />
              </label>
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={savingBook || !bTitle.trim()}
                  onClick={() => void handleSaveBook()}
                >
                  {savingBook ? 'Saving...' : 'Save lookbook'}
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={savingBook}
                  onClick={() => setEditingBook(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          {selected.looks.length > 0 && (
            <label className="field" style={{ maxWidth: 320 }}>
              <span className="field-label">Filter looks</span>
              <input
                type="search"
                value={lookFilter}
                placeholder="Title, caption, pieces or prompt"
                onChange={(event) => setLookFilter(event.target.value)}
              />
            </label>
          )}
          {selected.looks.length === 0 ? (
            <p className="field-hint">No looks yet. Add the first look above.</p>
          ) : filteredLooks.length === 0 ? (
            <p className="field-hint">No looks match this filter.</p>
          ) : (
            <div className="mv-scene-grid">
              {filteredLooks.map((look) => (
                <article key={look.id} className="mv-scene-card" data-look={look.id}>
                  <div className="mv-scene-frame">
                    {look.image_url ? (
                      <img src={look.image_url} alt={`Look illustration: ${look.title}`} loading="lazy" />
                    ) : (
                      <span className="mv-scene-placeholder">No look illustration yet</span>
                    )}
                    <span className="mv-scene-index">Look {look.order}</span>
                  </div>
                  <div className="mv-scene-body">
                    <div className="mv-scene-head">
                      <strong>{look.title}</strong>
                      {look.image_url && (
                        <span className="imagine-badge">
                          {look.image_generator === 'worker-model' ? 'Local image model' : 'Local demo'}
                        </span>
                      )}
                    </div>
                    {editingLookId === look.id ? (
                      <div className="creator-form">
                        <label className="field">
                          <span className="field-label">Look title</span>
                          <input
                            value={lEditTitle}
                            maxLength={120}
                            onChange={(event) => setLEditTitle(event.target.value)}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Caption</span>
                          <input
                            value={lEditCaption}
                            maxLength={400}
                            onChange={(event) => setLEditCaption(event.target.value)}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Garments (pieces)</span>
                          <input
                            value={lEditPieces}
                            maxLength={300}
                            onChange={(event) => setLEditPieces(event.target.value)}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Illustration prompt</span>
                          <textarea
                            rows={2}
                            value={lEditPrompt}
                            maxLength={400}
                            onChange={(event) => setLEditPrompt(event.target.value)}
                          />
                        </label>
                        <div className="creator-actions">
                          <button
                            type="button"
                            className="primary-button"
                            disabled={savingLook || !lEditTitle.trim() || !lEditPrompt.trim()}
                            onClick={() => void handleSaveLook(look.id)}
                          >
                            {savingLook ? 'Saving...' : 'Save look'}
                          </button>
                          <button
                            type="button"
                            className="text-button"
                            disabled={savingLook}
                            onClick={() => setEditingLookId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                    {look.caption && <p className="mv-scene-lyrics">{look.caption}</p>}
                    {look.pieces && <p className="field-hint">{look.pieces}</p>}
                    <p className="field-hint">{look.prompt}</p>
                    <div className="mv-scene-actions">
                      <button
                        type="button"
                        className="primary-button"
                        disabled={busy !== null}
                        onClick={() => void handleGenerate(look.id)}
                      >
                        {busy === look.id ? 'Making image…' : look.image_url ? 'Regenerate image' : 'Generate image'}
                      </button>
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={busy !== null}
                        onClick={() => startEditLook(look)}
                      >
                        Edit look
                      </button>
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={busy !== null}
                        onClick={() => void handleCutout(look.id)}
                      >
                        {busy === look.id ? 'Removing background…' : 'Remove background (Cutout)'}
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        disabled={busy !== null}
                        onClick={() => void handleDeleteLook(look.id)}
                      >
                        Remove
                      </button>
                    </div>
                    <div className="creator-form" aria-label={`Try on: ${look.title}`}>
                      <p className="field-hint">
                        Garment try-on needs local try-on worker; no fake try-on is produced.
                      </p>
                      <label className="field">
                        <span className="field-label">Garment image</span>
                        <input
                          type="file"
                          accept="image/*"
                          aria-label={`Garment image: ${look.title}`}
                          disabled={tryonBusy === look.id}
                          onChange={(event) =>
                            setTryonGarment((previous) => ({
                              ...previous,
                              [look.id]: event.target.files?.[0] ?? null,
                            }))
                          }
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Person photo (optional)</span>
                        <input
                          type="file"
                          accept="image/*"
                          aria-label={`Person photo (optional): ${look.title}`}
                          disabled={tryonBusy === look.id}
                          onChange={(event) =>
                            setTryonPerson((previous) => ({
                              ...previous,
                              [look.id]: event.target.files?.[0] ?? null,
                            }))
                          }
                        />
                      </label>
                      <div className="creator-actions">
                        <button
                          type="button"
                          className="secondary-button"
                          disabled={tryonBusy !== null}
                          onClick={() => void handleTryon(look.id)}
                        >
                          {tryonBusy === look.id
                            ? 'Checking try-on worker...'
                            : 'Try on (needs local try-on worker)'}
                        </button>
                      </div>
                      {tryonErrors[look.id] && (
                        <p className="form-error" role="alert">
                          {tryonErrors[look.id]}
                        </p>
                      )}
                    </div>
                      </>
                    )}
                    {look.cutout_url && (
                      <div className="clean-result" aria-label={`Cutout: ${look.title}`}>
                        <div className="creator-result-head">
                          <div>
                            <strong>{look.cutout_label || 'Local edit'}</strong>
                            <p className="field-hint">
                              Cutout from {look.cutout_source || 'look image'}
                            </p>
                          </div>
                        </div>
                        <img
                          src={look.cutout_url}
                          alt={`Cutout: ${look.title}`}
                          loading="lazy"
                        />
                        {look.cutout_note && <p className="field-hint">{look.cutout_note}</p>}
                        <a
                          className="text-button"
                          href={look.cutout_url}
                          download={`${selected.id}-${look.id}-cutout.png`}
                        >
                          Download cutout PNG
                        </a>
                      </div>
                    )}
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
