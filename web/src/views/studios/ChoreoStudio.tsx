import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addChoreoMove,
  choreoProjects,
  createChoreoProject,
  deleteChoreoMove,
  deleteChoreoProject,
  mirrorChoreoProject,
  scanChoreoProject,
  scribeChoreoProject,
  updateChoreoMove,
  updateChoreoProject,
  type ChoreoProject,
} from '../../api/choreo';
import { ScribeSummary } from './ScribeSummary';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function ChoreoStudio() {
  const [projects, setProjects] = useState<ChoreoProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [songTitle, setSongTitle] = useState('');
  const [bpm, setBpm] = useState('100');
  const [style, setStyle] = useState('');
  const [creating, setCreating] = useState(false);
  const [mName, setMName] = useState('');
  const [mCounts, setMCounts] = useState('8');
  const [mInstruction, setMInstruction] = useState('');
  const [mFormation, setMFormation] = useState('');
  const [adding, setAdding] = useState(false);
  const [editingProject, setEditingProject] = useState(false);
  const [eRoutineTitle, setERoutineTitle] = useState('');
  const [eRoutineSong, setERoutineSong] = useState('');
  const [eRoutineBpm, setERoutineBpm] = useState('100');
  const [eRoutineStyle, setERoutineStyle] = useState('');
  const [savingProject, setSavingProject] = useState(false);
  const [editingMoveId, setEditingMoveId] = useState<string | null>(null);
  const [emName, setEmName] = useState('');
  const [emCounts, setEmCounts] = useState('8');
  const [emInstruction, setEmInstruction] = useState('');
  const [emFormation, setEmFormation] = useState('');
  const [savingMove, setSavingMove] = useState(false);
  const [scribing, setScribing] = useState(false);
  const [copiedRoutine, setCopiedRoutine] = useState(false);
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [scanReplace, setScanReplace] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [mirrorFile, setMirrorFile] = useState<File | null>(null);
  const [mirrorBusy, setMirrorBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    choreoProjects()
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
    setCopiedRoutine(false);
  }, [selected?.id, selected?.moves]);

  function replaceProject(updated: ChoreoProject) {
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
      const project = await createChoreoProject({
        title: title.trim(),
        songTitle,
        bpm: Number(bpm) || 100,
        style,
      });
      setProjects((previous) => [project, ...previous]);
      setSelectedId(project.id);
      setTitle('');
      setSongTitle('');
      setBpm('100');
      setStyle('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteProject(projectId: string) {
    setError(null);
    try {
      await deleteChoreoProject(projectId);
      const remaining = projects.filter((project) => project.id !== projectId);
      setProjects(remaining);
      if (selectedId === projectId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  function startEditProject() {
    if (!selected) return;
    setEditingProject(true);
    setERoutineTitle(selected.title);
    setERoutineSong(selected.song_title);
    setERoutineBpm(String(selected.bpm));
    setERoutineStyle(selected.style);
  }

  async function handleSaveProject() {
    if (!selected || savingProject) return;
    if (!eRoutineTitle.trim()) return;
    setSavingProject(true);
    setError(null);
    try {
      const updated = await updateChoreoProject(selected.id, {
        title: eRoutineTitle.trim(),
        songTitle: eRoutineSong,
        bpm: Number(eRoutineBpm) || 100,
        style: eRoutineStyle,
      });
      replaceProject(updated);
      setEditingProject(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingProject(false);
    }
  }

  async function handleScribe() {
    if (!selected || scribing) return;
    setScribing(true);
    setError(null);
    try {
      replaceProject(await scribeChoreoProject(selected.id));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setScribing(false);
    }
  }

  async function handleMirrorCheck() {
    if (!selected || !mirrorFile || mirrorBusy) return;
    setMirrorBusy(true);
    setError(null);
    try {
      replaceProject(await mirrorChoreoProject(selected.id, mirrorFile));
      setMirrorFile(null);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setMirrorBusy(false);
    }
  }

  async function handleScan() {
    if (!selected || !scanFile || scanning) return;
    setScanning(true);
    setError(null);
    try {
      const updated = await scanChoreoProject(selected.id, scanFile, scanReplace);
      replaceProject(updated);
      setScanFile(null);
      setScanReplace(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setScanning(false);
    }
  }

  async function handleAddMove(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || adding || !mName.trim()) return;
    setAdding(true);
    setError(null);
    try {
      const move = await addChoreoMove(selected.id, {
        name: mName.trim(),
        counts: Number(mCounts) || 8,
        instruction: mInstruction,
        formation: mFormation,
      });
      replaceProject({ ...selected, moves: [...selected.moves, move] });
      setMName('');
      setMCounts('8');
      setMInstruction('');
      setMFormation('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAdding(false);
    }
  }

  function startEditMove(move: {
    id: string;
    name: string;
    counts: number;
    instruction: string;
    formation: string;
  }) {
    setEditingMoveId(move.id);
    setEmName(move.name);
    setEmCounts(String(move.counts));
    setEmInstruction(move.instruction);
    setEmFormation(move.formation);
  }

  async function handleSaveMove(moveId: string) {
    if (!selected || savingMove) return;
    if (!emName.trim()) return;
    setSavingMove(true);
    setError(null);
    try {
      const updated = await updateChoreoMove(selected.id, moveId, {
        name: emName.trim(),
        counts: Number(emCounts) || 1,
        instruction: emInstruction,
        formation: emFormation,
      });
      replaceProject({
        ...selected,
        moves: selected.moves.map((item) => (item.id === moveId ? updated : item)),
      });
      setEditingMoveId(null);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingMove(false);
    }
  }

  async function handleDeleteMove(moveId: string) {
    if (!selected) return;
    setError(null);
    try {
      await deleteChoreoMove(selected.id, moveId);
      replaceProject({
        ...selected,
        moves: selected.moves
          .filter((move) => move.id !== moveId)
          .map((move, index) => ({ ...move, order: index + 1 })),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  const timeline = useMemo(() => {
    if (!selected) return [];
    const tempo = Math.max(1, selected.bpm || 100);
    let cursor = 0;
    return selected.moves.map((move) => {
      const counts = Number(move.counts) || 0;
      const start = cursor;
      cursor += counts;
      return {
        ...move,
        startCount: start,
        endCount: cursor,
        startSeconds: (start * 60) / tempo,
        endSeconds: (cursor * 60) / tempo,
      };
    });
  }, [selected]);
  const totalCounts = timeline.length > 0 ? timeline[timeline.length - 1].endCount : 0;
  const totalSeconds = selected ? (totalCounts * 60) / Math.max(1, selected.bpm || 100) : 0;

  function buildRoutineText(): string {
    if (!selected) return '';
    const lines = [
      `${selected.title} - routine sheet`,
      `Song: ${selected.song_title || 'No song set'} | ${selected.bpm} BPM${selected.style ? ` | ${selected.style}` : ''}`,
    ];
    if (timeline.length === 0) {
      lines.push('', 'No moves yet.');
      return lines.join('\n');
    }
    lines.push('');
    timeline.forEach((item, index) => {
      lines.push(
        `${index + 1}. ${item.name} (${item.counts} counts, ${item.startCount}-${item.endCount}, ${item.startSeconds.toFixed(1)}s-${item.endSeconds.toFixed(1)}s)${item.formation ? ` [${item.formation}]` : ''}${item.instruction ? `: ${item.instruction}` : ''}`,
      );
    });
    return lines.join('\n');
  }

  async function handleCopyRoutine() {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(buildRoutineText());
      setCopiedRoutine(true);
    } catch {
      setError('Could not copy the routine text to the clipboard.');
    }
  }

  return (
    <div className="studio-page mv-studio">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Choreo / Dance Studio</p>
          <h1>Write a dance routine sheet</h1>
          <p className="studio-lede">
            Build an ordered move list with counts, formations and estimated timing from the BPM,
            then export a self-contained HTML or JSON routine sheet. Motion transfer and AI dance
            video are not applied yet.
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
      {loading && <p className="field-hint">Opening Choreo Studio…</p>}

      <div className="creator-grid mv-grid">
        <section className="creator-card" aria-label="New routine">
          <p className="eyebrow">Step 1</p>
          <h2>Start a routine</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Routine title</span>
              <input
                value={title}
                maxLength={120}
                placeholder="e.g. Lantern Shuffle"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Song title</span>
              <input value={songTitle} maxLength={120} onChange={(event) => setSongTitle(event.target.value)} />
            </label>
            <div className="mv-scene-row">
              <label className="field">
                <span className="field-label">BPM</span>
                <input
                  type="number"
                  min={40}
                  max={240}
                  value={bpm}
                  onChange={(event) => setBpm(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Style or level</span>
                <input
                  value={style}
                  maxLength={80}
                  placeholder="e.g. beginner"
                  onChange={(event) => setStyle(event.target.value)}
                />
              </label>
            </div>
            <div className="creator-actions">
              <button type="submit" className="primary-button" disabled={creating || !title.trim()}>
                {creating ? 'Creating locally…' : 'Create routine'}
              </button>
            </div>
          </form>
          <p className="eyebrow mv-list-label">Routines</p>
          {projects.length === 0 && !loading ? (
            <p className="field-hint">No routines yet.</p>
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
                      {project.bpm} BPM · {project.moves.length} move(s)
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selected && (
            <button type="button" className="text-button" onClick={() => void handleDeleteProject(selected.id)}>
              Delete this routine
            </button>
          )}
        </section>

        <section className="creator-card" aria-label="Add routine move">
          <p className="eyebrow">Step 2</p>
          <h2>Add a move</h2>
          {selected ? (
            <form className="creator-form" onSubmit={(event) => void handleAddMove(event)}>
              <label className="field">
                <span className="field-label">Move name</span>
                <input
                  value={mName}
                  maxLength={120}
                  placeholder="e.g. Step touch"
                  onChange={(event) => setMName(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Counts</span>
                <input
                  type="number"
                  min={1}
                  max={128}
                  value={mCounts}
                  onChange={(event) => setMCounts(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Instruction</span>
                <textarea
                  rows={2}
                  value={mInstruction}
                  maxLength={1000}
                  placeholder="Describe the steps for the dancers."
                  onChange={(event) => setMInstruction(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Formation</span>
                <input
                  value={mFormation}
                  maxLength={160}
                  placeholder="e.g. Two lines"
                  onChange={(event) => setMFormation(event.target.value)}
                />
              </label>
              <div className="creator-actions">
                <button type="submit" className="secondary-button" disabled={adding || !mName.trim()}>
                  {adding ? 'Adding…' : 'Add move'}
                </button>
              </div>
            </form>
          ) : (
            <p className="field-hint">Create or pick a routine first.</p>
          )}
          {selected && (
            <div className="creator-form">
              <h3>Scan a document</h3>
              <label className="field">
                <span className="field-label">Routine document</span>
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
                Replace existing routine notes with scanned text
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
                <div className="clean-result" aria-label="Choreo scan preview">
                  <p className="field-hint">
                    Scanned {selected.scan.filename}: {selected.scan.chars} chars -{' '}
                    {selected.scan.words} words.{' '}
                    {selected.scan.updated_notes
                      ? 'Updated the routine notes.'
                      : 'Kept the existing routine notes.'}{' '}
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
        <section className="mv-board" aria-label="Routine timeline">
          <div className="mv-board-head">
            <div>
              <p className="eyebrow">Step 3 · Routine sheet</p>
              <h2>{selected.title}</h2>
              <p className="field-hint">
                {selected.song_title || 'No song set'} · {selected.bpm} BPM · {timeline.length}{' '}
                move(s) · {totalCounts} counts · ~{totalSeconds.toFixed(1)}s
                {selected.style ? ` · ${selected.style}` : ''}
              </p>
            </div>
            <div className="mv-board-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={scribing || selected.moves.length === 0}
                onClick={() => void handleScribe()}
              >
                {scribing ? 'Labeling speakers...' : 'Label speakers & chapters'}
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={editingProject}
                onClick={startEditProject}
              >
                Edit routine
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={() => void handleCopyRoutine()}
              >
                {copiedRoutine ? 'Routine copied' : 'Copy routine text'}
              </button>
              <a className="primary-button" href={selected.export_url} download>
                Download HTML routine
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=pdf')}
                download
              >
                Download PDF routine
              </a>
              <a className="secondary-button" href={selected.json_url} download>
                Download JSON
              </a>
              <a className="text-button" href={selected.page_url} target="_blank" rel="noreferrer">
                Open routine page
              </a>
            </div>
          </div>
          {editingProject && (
            <div className="creator-form">
              <label className="field">
                <span className="field-label">Routine title</span>
                <input
                  value={eRoutineTitle}
                  maxLength={120}
                  onChange={(event) => setERoutineTitle(event.target.value)}
                />
              </label>
              <div className="mv-scene-row">
                <label className="field">
                  <span className="field-label">Song title</span>
                  <input
                    value={eRoutineSong}
                    maxLength={120}
                    onChange={(event) => setERoutineSong(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field-label">BPM</span>
                  <input
                    type="number"
                    min={40}
                    max={240}
                    value={eRoutineBpm}
                    onChange={(event) => setERoutineBpm(event.target.value)}
                  />
                </label>
              </div>
              <label className="field">
                <span className="field-label">Style</span>
                <input
                  value={eRoutineStyle}
                  maxLength={80}
                  onChange={(event) => setERoutineStyle(event.target.value)}
                />
              </label>
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={savingProject || !eRoutineTitle.trim()}
                  onClick={() => void handleSaveProject()}
                >
                  {savingProject ? 'Saving...' : 'Save routine'}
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
          {selected.scribe && (
            <ScribeSummary result={selected.scribe} label="Choreo scribe" />
          )}
          <div className="creator-form" aria-label="Mirror motion check">
            <h3>Mirror motion check</h3>
            <p className="field-hint">
              Upload a short dance video for a local frame-difference motion summary. Real-time
              face/hand tracking needs a local MediaPipe/worker.
            </p>
            <label className="field" style={{ maxWidth: 360 }}>
              <span className="field-label">Motion check video</span>
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime,image/*"
                disabled={mirrorBusy}
                onChange={(event) => setMirrorFile(event.target.files?.[0] ?? null)}
              />
              {mirrorFile && <span className="field-hint">{mirrorFile.name}</span>}
            </label>
            <div className="creator-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={mirrorBusy || !mirrorFile}
                onClick={() => void handleMirrorCheck()}
              >
                {mirrorBusy ? 'Analyzing motion...' : 'Check mirror motion'}
              </button>
            </div>
            {selected.mirror && (
              <div className="clean-result" aria-label="Choreo mirror report">
                <strong>
                  Motion score: {selected.mirror.motion_score}/100 (
                  {selected.mirror.motion_level})
                </strong>
                <p className="field-hint">
                  {selected.mirror.kind} - {selected.mirror.frames_sampled} frame(s) sampled -{' '}
                  {selected.mirror.filename}
                </p>
                <p className="creator-note">{selected.mirror.note}</p>
              </div>
            )}
          </div>
          {timeline.length === 0 ? (
            <p className="field-hint">No moves yet. Add the first move above.</p>
          ) : (
            <div className="mv-scene-grid">
              {timeline.map((move) => (
                <article key={move.id} className="clean-result ad-cue">
                  <div className="mv-scene-head">
                    <strong>
                      {move.order}. {move.name}
                    </strong>
                    <span className="imagine-badge">
                      {move.startCount}–{move.endCount}
                    </span>
                  </div>
                  <p className="field-hint">
                    {move.startSeconds.toFixed(1)}s – {move.endSeconds.toFixed(1)}s
                    {move.formation ? ` · ${move.formation}` : ''}
                  </p>
                  {move.instruction && <p className="mv-scene-lyrics">{move.instruction}</p>}
                  {editingMoveId === move.id ? (
                    <div className="creator-form">
                      <label className="field">
                        <span className="field-label">Move name</span>
                        <input
                          value={emName}
                          maxLength={120}
                          onChange={(event) => setEmName(event.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Counts</span>
                        <input
                          type="number"
                          min={1}
                          max={128}
                          value={emCounts}
                          onChange={(event) => setEmCounts(event.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Instruction</span>
                        <textarea
                          rows={2}
                          value={emInstruction}
                          maxLength={1000}
                          onChange={(event) => setEmInstruction(event.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Formation</span>
                        <input
                          value={emFormation}
                          maxLength={160}
                          onChange={(event) => setEmFormation(event.target.value)}
                        />
                      </label>
                      <div className="creator-actions">
                        <button
                          type="button"
                          className="primary-button"
                          disabled={savingMove || !emName.trim()}
                          onClick={() => void handleSaveMove(move.id)}
                        >
                          {savingMove ? 'Saving...' : 'Save move'}
                        </button>
                        <button
                          type="button"
                          className="text-button"
                          disabled={savingMove}
                          onClick={() => setEditingMoveId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="creator-actions">
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => startEditMove(move)}
                      >
                        Edit move
                      </button>
                      <button type="button" className="text-button" onClick={() => void handleDeleteMove(move.id)}>
                        Remove move
                      </button>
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
