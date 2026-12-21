import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  accessProjects,
  accessSignInfo,
  addAccessLine,
  createAccessProject,
  deleteAccessLine,
  deleteAccessProject,
  scanAccessProject,
  scribeAccessProject,
  updateAccessLine,
  updateAccessProject,
  type AccessProject,
  type AccessSignInfo,
} from '../../api/access';
import { ScribeSummary } from './ScribeSummary';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function LineRow({
  projectId,
  lineId,
  order,
  text,
  onSaved,
  onDeleted,
  onError,
}: {
  projectId: string;
  lineId: string;
  order: number;
  text: string;
  onSaved: (text: string) => void;
  onDeleted: () => void;
  onError: (message: string) => void;
}) {
  const [value, setValue] = useState(text);
  const [busy, setBusy] = useState(false);
  return (
    <article className="clean-result ad-cue">
      <label className="field">
        <span className="field-label">Line {order}</span>
        <textarea
          rows={2}
          value={value}
          maxLength={200}
          onChange={(event) => setValue(event.target.value)}
        />
      </label>
      <div className="creator-actions">
        <button
          type="button"
          className="secondary-button"
          disabled={busy || !value.trim() || value.trim() === text}
          onClick={() => {
            setBusy(true);
            updateAccessLine(projectId, lineId, value.trim())
              .then((updated) => onSaved(updated.text))
              .catch((caught) => onError(errorMessage(caught)))
              .finally(() => setBusy(false));
          }}
        >
          {busy ? 'Saving…' : 'Save line'}
        </button>
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            deleteAccessLine(projectId, lineId)
              .then(onDeleted)
              .catch((caught) => {
                onError(errorMessage(caught));
                setBusy(false);
              });
          }}
        >
          Remove
        </button>
      </div>
    </article>
  );
}

export function AccessStudio() {
  const [projects, setProjects] = useState<AccessProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [creating, setCreating] = useState(false);
  const [newLine, setNewLine] = useState('');
  const [adding, setAdding] = useState(false);
  const [editingPage, setEditingPage] = useState(false);
  const [aTitle, setATitle] = useState('');
  const [aSource, setASource] = useState('');
  const [savingPage, setSavingPage] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [scanReplace, setScanReplace] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scribing, setScribing] = useState(false);
  const [signInfo, setSignInfo] = useState<AccessSignInfo | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([accessProjects(), accessSignInfo().catch(() => null)])
      .then(([data, signData]) => {
        if (cancelled) return;
        setProjects(data.projects);
        setSignInfo(signData);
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
  useEffect(() => {
    setCopiedText(false);
  }, [selectedId, selected?.lines]);

  async function handleCopyEasyRead() {
    if (!selected) return;
    const text = selected.lines.map((line) => line.text).join('\n');
    if (!text.trim()) {
      setError('There are no easy-read lines to copy yet.');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(true);
    } catch {
      setError('Could not copy the easy-read text to the clipboard.');
    }
  }

  function replaceProject(updated: AccessProject) {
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
      const project = await createAccessProject({ title: title.trim(), source_text: sourceText });
      setProjects((previous) => [project, ...previous]);
      setSelectedId(project.id);
      setTitle('');
      setSourceText('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteProject(projectId: string) {
    setError(null);
    try {
      await deleteAccessProject(projectId);
      const remaining = projects.filter((project) => project.id !== projectId);
      setProjects(remaining);
      if (selectedId === projectId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  function startEditPage() {
    if (!selected) return;
    setEditingPage(true);
    setATitle(selected.title);
    setASource(selected.source_text);
  }

  async function handleSavePage() {
    if (!selected || savingPage) return;
    if (!aTitle.trim()) return;
    setSavingPage(true);
    setError(null);
    try {
      const updated = await updateAccessProject(selected.id, {
        title: aTitle.trim(),
        source_text: aSource,
      });
      replaceProject(updated);
      setEditingPage(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingPage(false);
    }
  }

  async function handleScribe() {
    if (!selected || scribing) return;
    setScribing(true);
    setError(null);
    try {
      replaceProject(await scribeAccessProject(selected.id));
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
      const updated = await scanAccessProject(selected.id, scanFile, scanReplace);
      replaceProject(updated);
      setScanFile(null);
      setScanReplace(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setScanning(false);
    }
  }

  async function handleAddLine(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || adding || !newLine.trim()) return;
    setAdding(true);
    setError(null);
    try {
      const line = await addAccessLine(selected.id, newLine.trim());
      replaceProject({ ...selected, lines: [...selected.lines, line] });
      setNewLine('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="studio-page mv-studio">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Access Studio</p>
          <h1>Draft a clear easy-read page</h1>
          <p className="studio-lede">
            Paste a long text and get an editable draft of short easy-read lines, then export a
            high-contrast page with large text. The draft comes from a local rule-based shortening
            pass (not an LLM) — review every line before publishing.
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
      {loading && <p className="field-hint">Opening Access Studio…</p>}

      <section className="creator-card" aria-label="Sign language avatar">
        <div className="mv-scene-head">
          <div>
            <p className="eyebrow">Sign language avatar</p>
            <h2>{signInfo?.label ?? 'Sign language avatar'}</h2>
          </div>
          <span className="imagine-badge">
            {signInfo?.available ? 'Available' : 'Unavailable'}
          </span>
        </div>
        <p className="field-hint">
          {signInfo?.note ??
            'Sign language avatar is unavailable: local sign-language avatar model not installed. No fake sign animation is produced.'}
        </p>
      </section>

      <div className="creator-grid mv-grid">
        <section className="creator-card" aria-label="New easy-read page">
          <p className="eyebrow">Step 1</p>
          <h2>Paste a source text</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Page title</span>
              <input
                value={title}
                maxLength={120}
                placeholder="e.g. Opening hours"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Source text</span>
              <textarea
                rows={7}
                value={sourceText}
                maxLength={30000}
                placeholder="Paste the full text. Long sentences will be shortened into draft lines."
                onChange={(event) => setSourceText(event.target.value)}
              />
            </label>
            <div className="creator-actions">
              <button type="submit" className="primary-button" disabled={creating || !title.trim()}>
                {creating ? 'Drafting locally…' : 'Draft easy-read page'}
              </button>
            </div>
          </form>
          <p className="eyebrow mv-list-label">Pages</p>
          {projects.length === 0 && !loading ? (
            <p className="field-hint">No easy-read pages yet.</p>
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
                    <span>{project.lines.length} line(s)</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selected && (
            <button type="button" className="text-button" onClick={() => void handleDeleteProject(selected.id)}>
              Delete this page
            </button>
          )}
        </section>

        <section className="creator-card" aria-label="Add easy-read line">
          <p className="eyebrow">Step 2</p>
          <h2>Add or check lines</h2>
          {selected ? (
            <form className="creator-form" onSubmit={(event) => void handleAddLine(event)}>
              <label className="field">
                <span className="field-label">New easy-read line</span>
                <textarea
                  rows={2}
                  value={newLine}
                  maxLength={200}
                  placeholder="One short idea per line."
                  onChange={(event) => setNewLine(event.target.value)}
                />
              </label>
              <div className="creator-actions">
                <button type="submit" className="secondary-button" disabled={adding || !newLine.trim()}>
                  {adding ? 'Adding…' : 'Add line'}
                </button>
              </div>
            </form>
          ) : (
            <p className="field-hint">Create or pick a page first.</p>
          )}
          {selected && (
            <div className="creator-form">
              <h3>Scan a document</h3>
              <label className="field">
                <span className="field-label">Document file</span>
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
                Replace the existing source text with scanned text
              </label>
              <div className="creator-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={scanning || !scanFile}
                  onClick={() => void handleScan()}
                >
                  {scanning ? 'Scanning document…' : 'Scan document'}
                </button>
              </div>
              {selected.scan && (
                <p className="field-hint">
                  Scanned {selected.scan.filename}: {selected.scan.chars} chars ·{' '}
                  {selected.scan.words} words. {selected.scan.note}
                </p>
              )}
            </div>
          )}
          {selected && <p className="creator-note">{selected.note}</p>}
        </section>
      </div>

      {selected && (
        <section className="mv-board" aria-label="Easy-read draft">
          <div className="mv-board-head">
            <div>
              <p className="eyebrow">Step 3 · Draft review</p>
              <h2>{selected.title}</h2>
              <p className="field-hint">
                {selected.lines.length} line(s) · {selected.label} · review before publishing
              </p>
            </div>
            <div className="mv-board-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={scribing || !selected.source_text.trim()}
                onClick={() => void handleScribe()}
              >
                {scribing ? 'Labeling speakers...' : 'Label speakers & chapters'}
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={editingPage}
                onClick={startEditPage}
              >
                Edit page
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={selected.lines.length === 0}
                onClick={() => void handleCopyEasyRead()}
              >
                {copiedText ? 'Easy-read text copied' : 'Copy easy-read text'}
              </button>
              <a className="primary-button" href={selected.export_url} download={`${selected.id}-easy-read.html`}>
                Download easy-read HTML
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=pdf')}
                download={`${selected.id}-easy-read.pdf`}
              >
                Download easy-read PDF
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=json')}
                download={`${selected.id}-easy-read.json`}
              >
                Download easy-read JSON
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=vtt')}
                download={`${selected.id}-captions.vtt`}
              >
                Download captions VTT
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=srt')}
                download={`${selected.id}-captions.srt`}
              >
                Download captions SRT
              </a>
              <a className="secondary-button" href={selected.page_url} target="_blank" rel="noreferrer">
                Open easy-read page
              </a>
            </div>
          </div>
          {selected.source_text && (
            <p className="field-hint">Source text: {selected.source_text.slice(0, 180)}</p>
          )}
          {editingPage && (
            <div className="creator-form">
              <label className="field">
                <span className="field-label">Page title</span>
                <input
                  value={aTitle}
                  maxLength={120}
                  onChange={(event) => setATitle(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Source text</span>
                <textarea
                  rows={4}
                  value={aSource}
                  maxLength={30000}
                  onChange={(event) => setASource(event.target.value)}
                />
              </label>
              <p className="field-hint">
                Changing the source text keeps the current easy-read lines; edit, add or remove
                lines above to rewrite the draft.
              </p>
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={savingPage || !aTitle.trim()}
                  onClick={() => void handleSavePage()}
                >
                  {savingPage ? 'Saving...' : 'Save page'}
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={savingPage}
                  onClick={() => setEditingPage(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          {selected.scribe && (
            <ScribeSummary result={selected.scribe} label="Access scribe" />
          )}
          {selected.lines.length === 0 ? (
            <p className="field-hint">No lines yet. Add the first short sentence above.</p>
          ) : (
            <div className="mv-scene-grid">
              {selected.lines.map((line) => (
                <LineRow
                  key={line.id}
                  projectId={selected.id}
                  lineId={line.id}
                  order={line.order}
                  text={line.text}
                  onSaved={(text) =>
                    replaceProject({
                      ...selected,
                      lines: selected.lines.map((item) =>
                        item.id === line.id ? { ...item, text } : item,
                      ),
                    })
                  }
                  onDeleted={() =>
                    replaceProject({
                      ...selected,
                      lines: selected.lines
                        .filter((item) => item.id !== line.id)
                        .map((item, index) => ({ ...item, order: index + 1 })),
                    })
                  }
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
