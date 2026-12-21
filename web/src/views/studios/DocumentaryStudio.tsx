import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addDocumentaryChapter,
  addDocumentarySource,
  createDocumentaryProject,
  deleteDocumentaryChapter,
  deleteDocumentaryProject,
  deleteDocumentarySource,
  documentaryProjects,
  scanDocumentaryProject,
  scribeDocumentaryProject,
  updateDocumentaryChapter,
  updateDocumentaryProject,
  updateDocumentarySource,
  type DocumentaryChapter,
  type DocumentaryProject,
  type DocumentarySource,
} from '../../api/documentary';
import { ErasePanel } from '../tools/ErasePanel';
import { RevoicePanel } from './RevoicePanel';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function DocumentaryStudio() {
  const [projects, setProjects] = useState<DocumentaryProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [intro, setIntro] = useState('');
  const [creating, setCreating] = useState(false);

  const [srcTitle, setSrcTitle] = useState('');
  const [srcKind, setSrcKind] = useState('interview');
  const [srcDate, setSrcDate] = useState('');
  const [srcTranscript, setSrcTranscript] = useState('');
  const [srcBusy, setSrcBusy] = useState(false);

  const [chTitle, setChTitle] = useState('');
  const [chNarration, setChNarration] = useState('');
  const [chSynthetic, setChSynthetic] = useState(true);
  const [chSourceId, setChSourceId] = useState('');
  const [chBusy, setChBusy] = useState(false);
  const [editingFilm, setEditingFilm] = useState(false);
  const [eFilmTitle, setEFilmTitle] = useState('');
  const [eFilmSubject, setEFilmSubject] = useState('');
  const [eFilmIntro, setEFilmIntro] = useState('');
  const [savingFilm, setSavingFilm] = useState(false);
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [ecTitle, setEcTitle] = useState('');
  const [ecNarration, setEcNarration] = useState('');
  const [ecSynthetic, setEcSynthetic] = useState(true);
  const [ecSourceId, setEcSourceId] = useState('');
  const [savingChapter, setSavingChapter] = useState(false);
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [esTitle, setEsTitle] = useState('');
  const [esKind, setEsKind] = useState('interview');
  const [esDate, setEsDate] = useState('');
  const [esTranscript, setEsTranscript] = useState('');
  const [savingSource, setSavingSource] = useState(false);
  const [copiedOutline, setCopiedOutline] = useState(false);
  const [scribing, setScribing] = useState(false);
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [scanReplace, setScanReplace] = useState(false);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    let cancelled = false;
    documentaryProjects()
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
  useEffect(() => {
    setCopiedOutline(false);
  }, [selected?.id, selected?.sources, selected?.chapters, selected?.title, selected?.subject]);

  function buildTreatmentOutline(): string {
    if (!selected) return '';
    const lines = [`${selected.title} - treatment outline`];
    if (selected.subject.trim()) lines.push(`Subject: ${selected.subject.trim()}`);
    if (selected.intro.trim()) lines.push('', selected.intro.trim());
    lines.push('', 'Sources:');
    if (selected.sources.length === 0) {
      lines.push('- (none yet)');
    } else {
      selected.sources.forEach((source) => {
        const details = [source.kind_title, source.date_label].filter(Boolean).join(', ');
        lines.push(`- [${source.label}] ${source.title}${details ? ` (${details})` : ''}`);
      });
    }
    lines.push('', 'Chapters:');
    if (selected.chapters.length === 0) {
      lines.push('- (none yet)');
    } else {
      selected.chapters.forEach((chapter) => {
        const source = selected.sources.find((item) => item.id === chapter.source_id);
        const citation = source ? ` [Source: ${source.title}]` : '';
        lines.push(`${chapter.order}. ${chapter.title} [${chapter.label}]${citation}`);
        if (chapter.narration.trim()) lines.push(chapter.narration.trim());
      });
    }
    return lines.join('\n');
  }

  async function handleCopyOutline() {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(buildTreatmentOutline());
      setCopiedOutline(true);
    } catch {
      setError('Could not copy the treatment outline to the clipboard.');
    }
  }

  function replaceProject(updated: DocumentaryProject) {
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
      const project = await createDocumentaryProject({
        title: title.trim(),
        subject,
        intro,
      });
      setProjects((previous) => [project, ...previous]);
      setSelectedId(project.id);
      setTitle('');
      setSubject('');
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
      await deleteDocumentaryProject(projectId);
      const remaining = projects.filter((project) => project.id !== projectId);
      setProjects(remaining);
      if (selectedId === projectId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  function startEditFilm() {
    if (!selected) return;
    setEditingFilm(true);
    setEFilmTitle(selected.title);
    setEFilmSubject(selected.subject);
    setEFilmIntro(selected.intro);
  }

  async function handleSaveFilm() {
    if (!selected || savingFilm) return;
    if (!eFilmTitle.trim()) return;
    setSavingFilm(true);
    setError(null);
    try {
      const updated = await updateDocumentaryProject(selected.id, {
        title: eFilmTitle.trim(),
        subject: eFilmSubject,
        intro: eFilmIntro,
      });
      replaceProject(updated);
      setEditingFilm(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingFilm(false);
    }
  }

  async function handleAddSource(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || srcBusy || !srcTitle.trim()) return;
    setSrcBusy(true);
    setError(null);
    try {
      const source = await addDocumentarySource(selected.id, {
        title: srcTitle.trim(),
        kind: srcKind,
        dateLabel: srcDate,
        transcript: srcTranscript,
      });
      replaceProject({ ...selected, sources: [...selected.sources, source] });
      setSrcTitle('');
      setSrcDate('');
      setSrcTranscript('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSrcBusy(false);
    }
  }

  async function handleDeleteSource(sourceId: string) {
    if (!selected) return;
    setError(null);
    try {
      await deleteDocumentarySource(selected.id, sourceId);
      replaceProject({
        ...selected,
        sources: selected.sources
          .filter((item) => item.id !== sourceId)
          .map((item, index) => ({ ...item, order: index + 1 })),
        chapters: selected.chapters.map((chapter) =>
          chapter.source_id === sourceId ? { ...chapter, source_id: '' } : chapter,
        ),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleScan() {
    if (!selected || !scanFile || scanning) return;
    setScanning(true);
    setError(null);
    try {
      const updated = await scanDocumentaryProject(selected.id, scanFile, scanReplace);
      replaceProject(updated);
      setScanFile(null);
      setScanReplace(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setScanning(false);
    }
  }

  async function handleAddChapter(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || chBusy || !chTitle.trim()) return;
    setChBusy(true);
    setError(null);
    try {
      const chapter = await addDocumentaryChapter(selected.id, {
        title: chTitle.trim(),
        narration: chNarration,
        synthetic: chSynthetic,
        sourceId: chSourceId,
      });
      replaceProject({ ...selected, chapters: [...selected.chapters, chapter] });
      setChTitle('');
      setChNarration('');
      setChSourceId('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setChBusy(false);
    }
  }

  function startEditSource(source: DocumentarySource) {
    setEditingSourceId(source.id);
    setEsTitle(source.title);
    setEsKind(source.kind);
    setEsDate(source.date_label);
    setEsTranscript(source.transcript);
  }

  async function handleSaveSource(sourceId: string) {
    if (!selected || savingSource) return;
    if (!esTitle.trim()) return;
    setSavingSource(true);
    setError(null);
    try {
      const updated = await updateDocumentarySource(selected.id, sourceId, {
        title: esTitle.trim(),
        kind: esKind,
        dateLabel: esDate,
        transcript: esTranscript,
      });
      replaceProject({
        ...selected,
        sources: selected.sources.map((item) =>
          item.id === sourceId ? updated : item,
        ),
      });
      setEditingSourceId(null);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingSource(false);
    }
  }

  function startEditChapter(chapter: DocumentaryChapter) {
    setEditingChapterId(chapter.id);
    setEcTitle(chapter.title);
    setEcNarration(chapter.narration);
    setEcSynthetic(chapter.synthetic);
    setEcSourceId(chapter.source_id);
  }

  async function handleSaveChapter(chapterId: string) {
    if (!selected || savingChapter) return;
    if (!ecTitle.trim()) return;
    setSavingChapter(true);
    setError(null);
    try {
      const updated = await updateDocumentaryChapter(selected.id, chapterId, {
        title: ecTitle.trim(),
        narration: ecNarration,
        synthetic: ecSynthetic,
        sourceId: ecSourceId,
      });
      replaceProject({
        ...selected,
        chapters: selected.chapters.map((item) =>
          item.id === chapterId ? updated : item,
        ),
      });
      setEditingChapterId(null);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingChapter(false);
    }
  }

  async function handleScribe() {
    if (!selected || scribing) return;
    setScribing(true);
    setError(null);
    try {
      replaceProject(await scribeDocumentaryProject(selected.id));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setScribing(false);
    }
  }

  async function handleDeleteChapter(chapterId: string) {
    if (!selected) return;
    setError(null);
    try {
      await deleteDocumentaryChapter(selected.id, chapterId);
      replaceProject({
        ...selected,
        chapters: selected.chapters
          .filter((item) => item.id !== chapterId)
          .map((item, index) => ({ ...item, order: index + 1 })),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <div className="studio-page mv-studio">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Documentary / Biopic Studio</p>
          <h1>Plan a documentary with honest labels</h1>
          <p className="studio-lede">
            Collect real interviews and archive notes, clearly labelled Real source, then write
            narration chapters marked editor-written or synthetic. Export a self-contained HTML
            treatment with citations. Audio/video render is not applied yet.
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
      {loading && <p className="field-hint">Opening Documentary Studio…</p>}

      <div className="creator-grid mv-grid">
        <section className="creator-card" aria-label="New documentary project">
          <p className="eyebrow">Step 1</p>
          <h2>Start a treatment</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Title</span>
              <input
                value={title}
                maxLength={120}
                placeholder="e.g. The Lantern Makers"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Subject</span>
              <input
                value={subject}
                maxLength={120}
                onChange={(event) => setSubject(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Short intro</span>
              <textarea
                rows={3}
                value={intro}
                maxLength={1200}
                onChange={(event) => setIntro(event.target.value)}
              />
            </label>
            <div className="creator-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={creating || !title.trim()}
              >
                {creating ? 'Creating locally…' : 'Create treatment'}
              </button>
            </div>
          </form>
          <p className="eyebrow mv-list-label">Projects</p>
          {projects.length === 0 && !loading ? (
            <p className="field-hint">No documentary projects yet.</p>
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
                      {project.sources.length} source(s) · {project.chapters.length} chapter(s)
                    </span>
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
              Delete this project
            </button>
          )}
        </section>

        <div className="creator-stack">
          <section className="creator-card" aria-label="Add real source">
            <p className="eyebrow">Step 2 · Real sources</p>
            <h2>Add interview or archive notes</h2>
            {selected ? (
              <>
              <form className="creator-form" onSubmit={(event) => void handleAddSource(event)}>
                <label className="field">
                  <span className="field-label">Source title</span>
                  <input
                    value={srcTitle}
                    maxLength={120}
                    onChange={(event) => setSrcTitle(event.target.value)}
                  />
                </label>
                <div className="mv-scene-row">
                  <label className="field">
                    <span className="field-label">Kind</span>
                    <select value={srcKind} onChange={(event) => setSrcKind(event.target.value)}>
                      <option value="interview">Interview transcript</option>
                      <option value="archive">Archive material</option>
                      <option value="note">Research note</option>
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">Date</span>
                    <input
                      value={srcDate}
                      maxLength={60}
                      placeholder="e.g. March 2024"
                      onChange={(event) => setSrcDate(event.target.value)}
                    />
                  </label>
                </div>
                <label className="field">
                  <span className="field-label">Transcript or notes</span>
                  <textarea
                    rows={3}
                    value={srcTranscript}
                    maxLength={12000}
                    onChange={(event) => setSrcTranscript(event.target.value)}
                  />
                </label>
                <div className="creator-actions">
                  <button
                    type="submit"
                    className="secondary-button"
                    disabled={srcBusy || !srcTitle.trim()}
                  >
                    {srcBusy ? 'Adding…' : 'Add real source'}
                  </button>
                </div>
              </form>
              <div className="creator-form">
                <h3>Scan a document into a source</h3>
                <label className="field">
                  <span className="field-label">Source document</span>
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
                  Replace the previously scanned source transcript instead of adding another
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
                  <div className="clean-result" aria-label="Documentary scan preview">
                    <p className="field-hint">
                      Scanned {selected.scan.filename}: {selected.scan.chars} chars -{' '}
                      {selected.scan.words} words - {selected.scan.source_title || 'source'}.
                      {selected.scan.replaced ? ' Replaced the scanned source transcript.' : ''}
                    </p>
                    <pre className="scan-text">{selected.scan.text.slice(0, 600)}</pre>
                  </div>
                )}
              </div>
              </>
            ) : (
              <p className="field-hint">Create or pick a project first.</p>
            )}
          </section>

          <section className="creator-card" aria-label="Add narration chapter">
            <p className="eyebrow">Step 3 · Chapters</p>
            <h2>Write narration chapters</h2>
            {selected ? (
              <form className="creator-form" onSubmit={(event) => void handleAddChapter(event)}>
                <label className="field">
                  <span className="field-label">Chapter title</span>
                  <input
                    value={chTitle}
                    maxLength={120}
                    onChange={(event) => setChTitle(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Narration draft</span>
                  <textarea
                    rows={3}
                    value={chNarration}
                    maxLength={4000}
                    onChange={(event) => setChNarration(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Cite source (optional)</span>
                  <select
                    value={chSourceId}
                    onChange={(event) => setChSourceId(event.target.value)}
                  >
                    <option value="">No citation</option>
                    {selected.sources.map((source) => (
                      <option key={source.id} value={source.id}>
                        {source.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field-hint">
                  <input
                    type="checkbox"
                    checked={chSynthetic}
                    onChange={(event) => setChSynthetic(event.target.checked)}
                  />{' '}
                  Mark this narration as Synthetic narration (not editor-written)
                </label>
                <div className="creator-actions">
                  <button
                    type="submit"
                    className="secondary-button"
                    disabled={chBusy || !chTitle.trim()}
                  >
                    {chBusy ? 'Adding…' : 'Add chapter'}
                  </button>
                </div>
              </form>
            ) : (
              <p className="field-hint">Create or pick a project first.</p>
            )}
          </section>
        </div>
      </div>

      {selected && (
        <section className="mv-board" aria-label="Documentary treatment">
          <div className="mv-board-head">
            <div>
              <p className="eyebrow">Step 4 · Treatment</p>
              <h2>{selected.title}</h2>
              <p className="field-hint">
                {selected.subject ? `Subject: ${selected.subject} · ` : ''}
                {selected.label} · local-only
              </p>
            </div>
            <div className="mv-board-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={editingFilm}
                onClick={startEditFilm}
              >
                Edit documentary
              </button>
              <a
                className="primary-button"
                href={selected.export_url}
                download={`${selected.id}-documentary.html`}
              >
                Download HTML treatment
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=pdf')}
                download={`${selected.id}-documentary.pdf`}
              >
                Download PDF treatment
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=json')}
                download={`${selected.id}-documentary.json`}
              >
                Download JSON treatment
              </a>
              <button
                type="button"
                className="secondary-button"
                disabled={scribing || (!selected.sources.some((source) => source.transcript.trim()) && !selected.intro.trim())}
                onClick={() => void handleScribe()}
              >
                {scribing ? 'Labeling speakers…' : 'Label speakers & chapters'}
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={() => void handleCopyOutline()}
              >
                {copiedOutline ? 'Treatment outline copied' : 'Copy treatment outline'}
              </button>
              <a className="secondary-button" href={selected.page_url} target="_blank" rel="noreferrer">
                Open treatment page
              </a>
            </div>
          </div>
          {editingFilm && (
            <div className="creator-form">
              <label className="field">
                <span className="field-label">Title</span>
                <input
                  value={eFilmTitle}
                  maxLength={120}
                  onChange={(event) => setEFilmTitle(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Subject</span>
                <input
                  value={eFilmSubject}
                  maxLength={120}
                  onChange={(event) => setEFilmSubject(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Short intro</span>
                <textarea
                  rows={3}
                  value={eFilmIntro}
                  maxLength={1200}
                  onChange={(event) => setEFilmIntro(event.target.value)}
                />
              </label>
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={savingFilm || !eFilmTitle.trim()}
                  onClick={() => void handleSaveFilm()}
                >
                  {savingFilm ? 'Saving...' : 'Save documentary'}
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={savingFilm}
                  onClick={() => setEditingFilm(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          <p className="creator-note">{selected.note}</p>

          {selected.scribe && (
            <div className="clean-result" aria-label="Documentary scribe">
              <div className="creator-result-head">
                <div>
                  <strong>Speakers &amp; chapters</strong>
                  <p className="field-hint">
                    {selected.scribe.speaker_count} speaker(s) · {selected.scribe.label}
                  </p>
                </div>
              </div>
              <div className="creator-actions">
                {selected.scribe.speakers.map((speaker) => (
                  <span key={speaker} className="imagine-badge">
                    {speaker}
                  </span>
                ))}
              </div>
              <ul className="tt-log">
                {selected.scribe.chapters.map((chapter) => (
                  <li key={chapter.order}>
                    <strong>
                      {chapter.order}. {chapter.title}
                    </strong>{' '}
                    — {chapter.summary}
                  </li>
                ))}
              </ul>
              <p className="creator-note">{selected.scribe.note}</p>
            </div>
          )}

          <h3>Real sources</h3>
          {selected.sources.length === 0 ? (
            <p className="field-hint">No real sources yet.</p>
          ) : (
            <div className="mv-scene-grid">
              {selected.sources.map((source) => (
                <article key={source.id} className="clean-result ad-cue" data-source={source.id}>
                  <div className="mv-scene-head">
                    <strong>{source.title}</strong>
                    <span className="imagine-badge">{source.label}</span>
                  </div>
                  {editingSourceId === source.id ? (
                    <div className="creator-form">
                      <label className="field">
                        <span className="field-label">Source title</span>
                        <input
                          value={esTitle}
                          maxLength={120}
                          onChange={(event) => setEsTitle(event.target.value)}
                        />
                      </label>
                      <div className="mv-scene-row">
                        <label className="field">
                          <span className="field-label">Kind</span>
                          <select value={esKind} onChange={(event) => setEsKind(event.target.value)}>
                            <option value="interview">Interview transcript</option>
                            <option value="archive">Archive material</option>
                            <option value="note">Research note</option>
                          </select>
                        </label>
                        <label className="field">
                          <span className="field-label">Date</span>
                          <input
                            value={esDate}
                            maxLength={60}
                            onChange={(event) => setEsDate(event.target.value)}
                          />
                        </label>
                      </div>
                      <label className="field">
                        <span className="field-label">Transcript or notes</span>
                        <textarea
                          rows={3}
                          value={esTranscript}
                          maxLength={12000}
                          onChange={(event) => setEsTranscript(event.target.value)}
                        />
                      </label>
                      <div className="creator-actions">
                        <button
                          type="button"
                          className="primary-button"
                          disabled={savingSource || !esTitle.trim()}
                          onClick={() => void handleSaveSource(source.id)}
                        >
                          {savingSource ? 'Saving...' : 'Save source'}
                        </button>
                        <button
                          type="button"
                          className="text-button"
                          disabled={savingSource}
                          onClick={() => setEditingSourceId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                  <p className="field-hint">
                    {source.kind_title}
                    {source.date_label ? ` · ${source.date_label}` : ''}
                  </p>
                  {source.transcript && <p className="mv-scene-lyrics">{source.transcript}</p>}
                  <div className="creator-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => startEditSource(source)}
                    >
                      Edit source
                    </button>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => void handleDeleteSource(source.id)}
                    >
                      Remove source
                    </button>
                  </div>
                    </>
                  )}
                </article>
              ))}
            </div>
          )}

          <h3>Narration chapters</h3>
          {selected.chapters.length === 0 ? (
            <p className="field-hint">No chapters yet.</p>
          ) : (
            <div className="mv-scene-grid">
              {selected.chapters.map((chapter) => {
                const cited = selected.sources.find((s) => s.id === chapter.source_id);
                return (
                  <article key={chapter.id} className="clean-result ad-cue" data-chapter={chapter.id}>
                    <div className="mv-scene-head">
                      <strong>
                        {chapter.order}. {chapter.title}
                      </strong>
                      <span className="imagine-badge">{chapter.label}</span>
                    </div>
                    {editingChapterId === chapter.id ? (
                      <div className="creator-form">
                        <label className="field">
                          <span className="field-label">Chapter title</span>
                          <input
                            value={ecTitle}
                            maxLength={120}
                            onChange={(event) => setEcTitle(event.target.value)}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Narration draft</span>
                          <textarea
                            rows={3}
                            value={ecNarration}
                            maxLength={4000}
                            onChange={(event) => setEcNarration(event.target.value)}
                          />
                        </label>
                        <label className="field-hint">
                          <input
                            type="checkbox"
                            checked={ecSynthetic}
                            onChange={(event) => setEcSynthetic(event.target.checked)}
                          />{' '}
                          Synthetic narration (unchecked = editor-written narration)
                        </label>
                        <label className="field">
                          <span className="field-label">Cite source (optional)</span>
                          <select
                            value={ecSourceId}
                            onChange={(event) => setEcSourceId(event.target.value)}
                          >
                            <option value="">No citation</option>
                            {selected.sources.map((source) => (
                              <option key={source.id} value={source.id}>
                                {source.title}
                              </option>
                            ))}
                          </select>
                        </label>
                        <div className="creator-actions">
                          <button
                            type="button"
                            className="primary-button"
                            disabled={savingChapter || !ecTitle.trim()}
                            onClick={() => void handleSaveChapter(chapter.id)}
                          >
                            {savingChapter ? 'Saving...' : 'Save chapter'}
                          </button>
                          <button
                            type="button"
                            className="text-button"
                            disabled={savingChapter}
                            onClick={() => setEditingChapterId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                    {chapter.narration && <p className="mv-scene-lyrics">{chapter.narration}</p>}
                    {cited && <p className="field-hint">Source: {cited.title}</p>}
                    <div className="creator-actions">
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => startEditChapter(chapter)}
                      >
                        Edit chapter
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => void handleDeleteChapter(chapter.id)}
                      >
                        Remove chapter
                      </button>
                    </div>
                      </>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      <details className="creator-card documentary-revoice-card" aria-label="Revoice a narration clip">
        <summary>
          <strong>Revoice a narration clip</strong>
        </summary>
        <RevoicePanel />
      </details>

      <details className="creator-card documentary-erase-card" aria-label="Remove an object from a still or clip">
        <summary>
          <strong>Remove an object from a still or clip</strong>
        </summary>
        <ErasePanel compact />
      </details>
    </div>
  );
}
