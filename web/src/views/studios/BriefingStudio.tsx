import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  analyzeBriefingProject,
  briefingProjects,
  createBriefingProject,
  deleteBriefingProject,
  scanBriefingProject,
  scribeBriefingProject,
  transcribeBriefingProject,
  updateBriefingProject,
  type BriefingProject,
} from '../../api/briefing';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function AnalysisList({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="clean-result ad-cue">
      <strong>
        {title} ({items.length})
      </strong>
      {items.length === 0 ? (
        <p className="field-hint">None detected.</p>
      ) : (
        <ul className="tt-log">
          {items.map((item, index) => (
            <li key={`${title}-${index}`}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function BriefingStudio() {
  const [projects, setProjects] = useState<BriefingProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [sourceLabel, setSourceLabel] = useState('');
  const [transcript, setTranscript] = useState('');
  const [creating, setCreating] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [scribing, setScribing] = useState(false);
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [scanReplace, setScanReplace] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [editingBriefing, setEditingBriefing] = useState(false);
  const [eBriefTitle, setEBriefTitle] = useState('');
  const [eBriefSource, setEBriefSource] = useState('');
  const [eBriefTranscript, setEBriefTranscript] = useState('');
  const [savingBriefing, setSavingBriefing] = useState(false);
  const [copyingMarkdown, setCopyingMarkdown] = useState(false);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);

  useEffect(() => {
    let cancelled = false;
    briefingProjects()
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
    setCopiedMarkdown(false);
  }, [selected?.id]);

  async function handleCopyMarkdown() {
    if (!selected || copyingMarkdown) return;
    setCopyingMarkdown(true);
    setError(null);
    try {
      const url = selected.json_url.replace('format=json', 'format=md');
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Could not read the Markdown briefing (${response.status}).`);
      }
      const text = await response.text();
      if (!text.trim()) {
        setError('The Markdown briefing is empty.');
        return;
      }
      await navigator.clipboard.writeText(text);
      setCopiedMarkdown(true);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCopyingMarkdown(false);
    }
  }

  function replaceProject(updated: BriefingProject) {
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
      const project = await createBriefingProject({
        title: title.trim(),
        transcript,
        sourceLabel,
      });
      setProjects((previous) => [project, ...previous]);
      setSelectedId(project.id);
      setTitle('');
      setSourceLabel('');
      setTranscript('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleAnalyze() {
    if (!selected || analyzing) return;
    setAnalyzing(true);
    setError(null);
    try {
      replaceProject(await analyzeBriefingProject(selected.id));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleScribe() {
    if (!selected || scribing) return;
    setScribing(true);
    setError(null);
    try {
      replaceProject(await scribeBriefingProject(selected.id));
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
      const updated = await scanBriefingProject(selected.id, scanFile, scanReplace);
      replaceProject(updated);
      setScanFile(null);
      setScanReplace(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setScanning(false);
    }
  }

  async function handleTranscribe(file: File | null) {
    if (!selected || !file || transcribing) return;
    setTranscribing(true);
    setError(null);
    try {
      const updated = await transcribeBriefingProject(selected.id, file);
      replaceProject(updated);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setTranscribing(false);
    }
  }

  function startEditBriefing() {
    if (!selected) return;
    setEditingBriefing(true);
    setEBriefTitle(selected.title);
    setEBriefSource(selected.source_label);
    setEBriefTranscript(selected.transcript);
  }

  async function handleSaveBriefing() {
    if (!selected || savingBriefing) return;
    if (!eBriefTitle.trim()) return;
    setSavingBriefing(true);
    setError(null);
    try {
      const updated = await updateBriefingProject(selected.id, {
        title: eBriefTitle.trim(),
        sourceLabel: eBriefSource,
        transcript: eBriefTranscript,
      });
      replaceProject(updated);
      setEditingBriefing(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingBriefing(false);
    }
  }

  async function handleDelete(projectId: string) {
    setError(null);
    try {
      await deleteBriefingProject(projectId);
      const remaining = projects.filter((project) => project.id !== projectId);
      setProjects(remaining);
      if (selectedId === projectId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <div className="studio-page mv-studio">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Briefing / Meeting Intelligence Studio</p>
          <h1>Turn a transcript into a local briefing</h1>
          <p className="studio-lede">
            Paste meeting notes or a transcript, run a deterministic local pass to pull out
            summary lines, decisions, action items and open questions, then export an HTML or JSON
            briefing. This is a rule-based extractor, not an LLM summary.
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
      {loading && <p className="field-hint">Opening Briefing Studio…</p>}

      <div className="creator-grid mv-grid">
        <section className="creator-card" aria-label="New briefing">
          <p className="eyebrow">Step 1</p>
          <h2>Paste a transcript</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Meeting or briefing title</span>
              <input
                value={title}
                maxLength={120}
                placeholder="e.g. Launch sync"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Source label (optional)</span>
              <input
                value={sourceLabel}
                maxLength={120}
                placeholder="e.g. Weekly meeting"
                onChange={(event) => setSourceLabel(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Transcript or notes</span>
              <textarea
                rows={8}
                value={transcript}
                maxLength={40000}
                placeholder={'One line or sentence per point.\nWe agreed to launch on Friday.\nMara will update the page.'}
                onChange={(event) => setTranscript(event.target.value)}
              />
            </label>
            <div className="creator-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={creating || !title.trim()}
              >
                {creating ? 'Saving locally…' : 'Create briefing'}
              </button>
            </div>
          </form>
          <p className="eyebrow mv-list-label">Briefings</p>
          {projects.length === 0 && !loading ? (
            <p className="field-hint">No briefings yet.</p>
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
                      {project.source_label || 'Local transcript'} ·{' '}
                      {project.analysis ? `${project.analysis.line_count} lines analyzed` : 'Draft'}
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
              onClick={() => void handleDelete(selected.id)}
            >
              Delete this briefing
            </button>
          )}
        </section>

        <section className="creator-card" aria-label="Briefing details">
          <p className="eyebrow">Step 2</p>
          <h2>Analyze locally</h2>
          {selected ? (
            <>
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={analyzing || !selected.transcript.trim()}
                  onClick={() => void handleAnalyze()}
                >
                  {analyzing ? 'Analyzing locally…' : 'Analyze transcript'}
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={scribing || !selected.transcript.trim()}
                  onClick={() => void handleScribe()}
                >
                  {scribing ? 'Labeling speakers…' : 'Label speakers & chapters'}
                </button>
                <a className="secondary-button" href={selected.export_url} download>
                  Download HTML briefing
                </a>
                <a className="secondary-button" href={selected.json_url} download>
                  Download JSON
                </a>
                <a
                  className="secondary-button"
                  href={selected.json_url.replace('format=json', 'format=pdf')}
                  download
                >
                  Download PDF briefing
                </a>
                <a
                  className="secondary-button"
                  href={selected.json_url.replace('format=json', 'format=md')}
                  download
                >
                  Download Markdown
                </a>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={copyingMarkdown}
                  onClick={() => void handleCopyMarkdown()}
                >
                  {copiedMarkdown ? 'Markdown copied' : 'Copy Markdown'}
                </button>
                <a className="text-button" href={selected.page_url} target="_blank" rel="noreferrer">
                  Open briefing page
                </a>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={editingBriefing}
                  onClick={startEditBriefing}
                >
                  Edit briefing
                </button>
              </div>
              {editingBriefing && (
                <div className="creator-form">
                  <label className="field">
                    <span className="field-label">Meeting or briefing title</span>
                    <input
                      value={eBriefTitle}
                      maxLength={120}
                      onChange={(event) => setEBriefTitle(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Source label (optional)</span>
                    <input
                      value={eBriefSource}
                      maxLength={120}
                      onChange={(event) => setEBriefSource(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Transcript or notes</span>
                    <textarea
                      rows={5}
                      value={eBriefTranscript}
                      maxLength={40000}
                      onChange={(event) => setEBriefTranscript(event.target.value)}
                    />
                  </label>
                  <p className="field-hint">
                    Changing the transcript clears the previous analysis; run Analyze transcript again.
                  </p>
                  <div className="creator-actions">
                    <button
                      type="button"
                      className="primary-button"
                      disabled={savingBriefing || !eBriefTitle.trim()}
                      onClick={() => void handleSaveBriefing()}
                    >
                      {savingBriefing ? 'Saving...' : 'Save briefing'}
                    </button>
                    <button
                      type="button"
                      className="text-button"
                      disabled={savingBriefing}
                      onClick={() => setEditingBriefing(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
              <label className="field">
                <span className="field-label">
                  Upload audio or video to transcribe locally (optional)
                </span>
                <input
                  type="file"
                  accept="audio/*,video/mp4,video/webm,video/quicktime,.mp3,.wav,.m4a"
                  disabled={transcribing}
                  onChange={(event) => void handleTranscribe(event.target.files?.[0] ?? null)}
                />
                <span className="field-hint">
                  {transcribing
                    ? 'Transcribing locally…'
                    : 'Uses the local speech helper; the transcript replaces the notes below and resets analysis.'}
                </span>
              </label>
              <div className="creator-form">
                <label className="field">
                  <span className="field-label">Scan a document into the transcript (optional)</span>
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
                  Replace the existing transcript with scanned text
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
              </div>
              {selected.scan && (
                <p className="field-hint">
                  Scanned {selected.scan.filename}: {selected.scan.chars} chars ·{' '}
                  {selected.scan.words} words. {selected.scan.note}
                </p>
              )}
              {selected.transcript && (
                <p className="field-hint">Transcript: {selected.transcript.slice(0, 180)}</p>
              )}
              <p className="creator-note">{selected.note}</p>
            </>
          ) : (
            <p className="field-hint">Create or pick a briefing first.</p>
          )}
        </section>
      </div>

      {selected && (
        <section className="mv-board" aria-label="Briefing analysis">
          <div className="mv-board-head">
            <div>
              <p className="eyebrow">Step 3 · Briefing pack</p>
              <h2>{selected.title}</h2>
              <p className="field-hint">
                {selected.analysis
                  ? `${selected.analysis.label} · ${selected.analysis.line_count} line(s) · ${selected.analysis.method}`
                  : 'Not analyzed yet. Click Analyze transcript.'}
              </p>
            </div>
          </div>
          {selected.analysis ? (
            <div className="mv-scene-grid">
              <AnalysisList title="Summary lines" items={selected.analysis.summary} />
              <AnalysisList title="Decisions" items={selected.analysis.decisions} />
              <AnalysisList title="Action items" items={selected.analysis.actions} />
              <AnalysisList title="Open questions" items={selected.analysis.questions} />
            </div>
          ) : (
            <p className="field-hint">
              Run the local rule-based pass to see summary lines, decisions, actions and questions.
            </p>
          )}
          {selected.scribe && (
            <div className="clean-result" aria-label="Briefing scribe">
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
        </section>
      )}
    </div>
  );
}
