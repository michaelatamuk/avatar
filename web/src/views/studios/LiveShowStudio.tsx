import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addLiveShowCue,
  attachLiveShowSound,
  clearLiveShowSound,
  createLiveShowProject,
  deleteLiveShowCue,
  deleteLiveShowProject,
  liveShowObsControl,
  liveShowProjects,
  liveShowState,
  scanLiveShowProject,
  scribeLiveShowProject,
  updateLiveShowCue,
  updateLiveShowProject,
  type LiveShowCue,
  type LiveShowProject,
} from '../../api/liveShow';
import { soundClips, type SoundClip } from '../../api/sound';
import { Avatar3DClipCard } from '../tools/Avatar3DClipCard';
import { RevoicePanel } from './RevoicePanel';
import { ScribeSummary } from './ScribeSummary';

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

function CueCard({
  projectId,
  cue,
  onUpdated,
  onDeleted,
  onError,
}: {
  projectId: string;
  cue: LiveShowCue;
  onUpdated: (cue: LiveShowCue) => void;
  onDeleted: (cueId: string) => void;
  onError: (message: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [cTitle, setCTitle] = useState(cue.title);
  const [cOffset, setCOffset] = useState(String(cue.offset_seconds));
  const [cDuration, setCDuration] = useState(String(cue.duration_seconds));
  const [cKind, setCKind] = useState(cue.kind);
  const [cOverlay, setCOverlay] = useState(cue.overlay_text);
  const [cNotes, setCNotes] = useState(cue.notes);
  const [busy, setBusy] = useState(false);

  function startEdit() {
    setEditing(true);
    setCTitle(cue.title);
    setCOffset(String(cue.offset_seconds));
    setCDuration(String(cue.duration_seconds));
    setCKind(cue.kind);
    setCOverlay(cue.overlay_text);
    setCNotes(cue.notes);
  }

  async function handleSave() {
    if (busy || !cTitle.trim()) return;
    setBusy(true);
    try {
      const saved = await updateLiveShowCue(projectId, cue.id, {
        title: cTitle.trim(),
        offsetSeconds: Number(cOffset) || 0,
        durationSeconds: Number(cDuration) || 60,
        kind: cKind,
        overlayText: cOverlay,
        notes: cNotes,
      });
      onUpdated(saved);
      setEditing(false);
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (busy) return;
    setBusy(true);
    try {
      await deleteLiveShowCue(projectId, cue.id);
      onDeleted(cue.id);
    } catch (caught) {
      onError(errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <article className="clean-result ad-cue" data-cue={cue.id}>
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
      {editing ? (
        <div className="creator-form">
          <label className="field">
            <span className="field-label">Cue title</span>
            <input
              value={cTitle}
              maxLength={120}
              onChange={(event) => setCTitle(event.target.value)}
            />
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
            <input
              value={cOverlay}
              maxLength={160}
              onChange={(event) => setCOverlay(event.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">Notes</span>
            <textarea
              rows={2}
              value={cNotes}
              maxLength={1000}
              onChange={(event) => setCNotes(event.target.value)}
            />
          </label>
          <div className="creator-actions">
            <button
              type="button"
              className="primary-button"
              disabled={busy || !cTitle.trim()}
              onClick={() => void handleSave()}
            >
              {busy ? 'Saving...' : 'Save cue'}
            </button>
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="creator-actions">
          <button type="button" className="secondary-button" onClick={startEdit}>
            Edit cue
          </button>
          <button type="button" className="text-button" onClick={() => void handleDelete()}>
            Remove cue
          </button>
        </div>
      )}
    </article>
  );
}

export function LiveShowStudio() {
  const [projects, setProjects] = useState<LiveShowProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [obsBusy, setObsBusy] = useState(false);
  const [obsMessage, setObsMessage] = useState('');
  const [liveTitle, setLiveTitle] = useState('');
  const [showAvatar3dClip, setShowAvatar3dClip] = useState(false);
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
  const [scribing, setScribing] = useState(false);
  const [copiedRundown, setCopiedRundown] = useState(false);
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [scanReplace, setScanReplace] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [soundList, setSoundList] = useState<SoundClip[]>([]);
  const [soundChoice, setSoundChoice] = useState('');
  const [soundBusy, setSoundBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([liveShowProjects(), soundClips().catch(() => ({ clips: [] as SoundClip[] }))])
      .then(([data, soundData]) => {
        if (cancelled) return;
        setProjects(data.projects);
        setSoundList(soundData.clips);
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
    setCopiedRundown(false);
  }, [selected?.id, selected?.cues, selected?.title, selected?.host]);
  useEffect(() => {
    setSoundChoice(selected?.sound_id ?? '');
  }, [selected?.id, selected?.sound_id]);

  async function handleObs(action: 'start' | 'stop' | 'switch') {
    if (!selected || obsBusy) return;
    setObsBusy(true);
    setObsMessage('');
    try {
      const result = await liveShowObsControl(selected.id, action);
      setObsMessage(`${result.request_type}: ${result.note}`);
    } catch (caught) {
      setObsMessage(errorMessage(caught));
    } finally {
      setObsBusy(false);
    }
  }

  async function handleLiveState() {
    if (!selected) return;
    try {
      const state = await liveShowState(selected.id, 0);
      setLiveTitle(state.active_cue_title || 'No active cue');
    } catch (caught) {
      setObsMessage(errorMessage(caught));
    }
  }

  async function handleAttachSound() {
    if (!selected || soundBusy || !soundChoice) return;
    setSoundBusy('attach');
    setError(null);
    try {
      replaceProject(await attachLiveShowSound(selected.id, soundChoice));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSoundBusy(null);
    }
  }

  async function handleClearSound() {
    if (!selected || soundBusy) return;
    setSoundBusy('clear');
    setError(null);
    try {
      replaceProject(await clearLiveShowSound(selected.id));
      setSoundChoice('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSoundBusy(null);
    }
  }

  function formatClock(seconds: number): string {
    const total = Math.max(0, Math.round(seconds));
    const minutes = Math.floor(total / 60);
    const rest = total % 60;
    return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
  }

  function buildRundownText(): string {
    if (!selected) return '';
    const lines = [`${selected.title} - rundown`];
    if (selected.host.trim()) lines.push(`Host: ${selected.host.trim()}`);
    if (selected.intro.trim()) lines.push('', selected.intro.trim());
    if (selected.cues.length === 0) {
      lines.push('', 'No cues yet.');
      return lines.join('\n');
    }
    lines.push('');
    selected.cues.forEach((cue) => {
      const start = formatClock(cue.offset_seconds);
      const end = formatClock(cue.offset_seconds + cue.duration_seconds);
      lines.push(`${cue.order}. ${start} - ${end} ${cue.title} (${cue.kind_title})`);
      if (cue.overlay_text.trim()) lines.push(`Overlay: ${cue.overlay_text.trim()}`);
      if (cue.notes.trim()) lines.push(`Notes: ${cue.notes.trim()}`);
    });
    return lines.join('\n');
  }

  async function handleCopyRundown() {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(buildRundownText());
      setCopiedRundown(true);
    } catch {
      setError('Could not copy the rundown text to the clipboard.');
    }
  }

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

  async function handleScribe() {
    if (!selected || scribing) return;
    setScribing(true);
    setError(null);
    try {
      replaceProject(await scribeLiveShowProject(selected.id));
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
      const updated = await scanLiveShowProject(selected.id, scanFile, scanReplace);
      replaceProject(updated);
      setScanFile(null);
      setScanReplace(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setScanning(false);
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
          {selected && (
            <div className="creator-form">
              <h3>Scan a document</h3>
              <label className="field">
                <span className="field-label">Show document</span>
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
                Replace the existing show intro with scanned text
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
                <div className="clean-result" aria-label="Live Show scan preview">
                  <p className="field-hint">
                    Scanned {selected.scan.filename}: {selected.scan.chars} chars -{' '}
                    {selected.scan.words} words.{' '}
                    {selected.scan.updated_intro
                      ? 'Updated the show intro.'
                      : 'Kept the existing show intro.'}{' '}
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
                disabled={scribing || (selected.cues.length === 0 && !selected.intro.trim())}
                onClick={() => void handleScribe()}
              >
                {scribing ? 'Labeling speakers...' : 'Label speakers & chapters'}
              </button>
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
              <button
                type="button"
                className="secondary-button"
                onClick={() => void handleCopyRundown()}
              >
                {copiedRundown ? 'Rundown copied' : 'Copy rundown text'}
              </button>
              <a className="text-button" href={selected.page_url} target="_blank" rel="noreferrer">
                Open rundown page
              </a>
              <a
                className="secondary-button"
                href={`/api/live-show/projects/${encodeURIComponent(selected.id)}/overlay`}
                target="_blank"
                rel="noreferrer"
              >
                Open OBS overlay source
              </a>
              <a
                className="secondary-button"
                href={`/api/live-show/projects/${encodeURIComponent(selected.id)}/obs`}
                download={`${selected.id}-obs-scene.json`}
              >
                Download OBS scene JSON
              </a>
              <button type="button" className="secondary-button" disabled={obsBusy} onClick={() => void handleObs('start')}>
                OBS start stream
              </button>
              <button type="button" className="secondary-button" disabled={obsBusy} onClick={() => void handleObs('stop')}>
                OBS stop stream
              </button>
              <button type="button" className="secondary-button" disabled={obsBusy} onClick={() => void handleObs('switch')}>
                OBS switch scene
              </button>
              <button type="button" className="secondary-button" onClick={() => void handleLiveState()}>
                Check elapsed=0 cue
              </button>
              {obsMessage && <p className="field-hint">{obsMessage}</p>}
              {liveTitle && <p className="field-hint">Cue at 0s: {liveTitle}</p>}
            </div>
          </div>
          <div className="creator-form" role="region" aria-label="Show stinger sound">
            <h3>Show stinger sound</h3>
            <p className="field-hint">
              Attach a local Sound clip as the show stinger.
            </p>
            <label className="field" style={{ maxWidth: 360 }}>
              <span className="field-label">Sound clip</span>
              <select
                aria-label="Show stinger clip"
                value={soundChoice}
                onChange={(event) => setSoundChoice(event.target.value)}
              >
                <option value="">No stinger</option>
                {soundList.map((clip) => (
                  <option key={clip.id} value={clip.id}>
                    {clip.title} ({clip.duration}s)
                  </option>
                ))}
              </select>
            </label>
            <div className="creator-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={soundBusy !== null || !soundChoice}
                onClick={() => void handleAttachSound()}
              >
                {soundBusy === 'attach' ? 'Attaching...' : 'Attach stinger'}
              </button>
              <button
                type="button"
                className="text-button"
                disabled={
                  soundBusy !== null ||
                  !(selected.sound_audio_url || selected.sound)
                }
                onClick={() => void handleClearSound()}
              >
                {soundBusy === 'clear' ? 'Clearing...' : 'Clear stinger'}
              </button>
            </div>
            {selected.sound_audio_url && (
              <div className="clean-result" aria-label="Show stinger player">
                <span className="field-label">
                  {selected.sound_title || selected.sound?.title || 'Show stinger'}
                </span>
                <audio
                  controls
                  src={selected.sound_audio_url}
                  aria-label="Show stinger"
                />
                {selected.sound?.note && (
                  <p className="field-hint">{selected.sound.note}</p>
                )}
              </div>
            )}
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
          {selected.scribe && (
            <ScribeSummary result={selected.scribe} label="Live Show scribe" />
          )}
          {selected.cues.length === 0 ? (
            <p className="field-hint">No cues yet. Add the intro cue above.</p>
          ) : (
            <div className="mv-scene-grid">
              {selected.cues.map((cue) => (
                <CueCard
                  key={cue.id}
                  projectId={selected.id}
                  cue={cue}
                  onUpdated={(updated) =>
                    replaceProject({
                      ...selected,
                      cues: selected.cues.map((item) =>
                        item.id === updated.id ? updated : item,
                      ),
                    })
                  }
                  onDeleted={(cueId) =>
                    replaceProject({
                      ...selected,
                      cues: selected.cues
                        .filter((item) => item.id !== cueId)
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

      <details className="creator-card live-show-revoice-card" aria-label="Revoice a host clip">
        <summary>
          <strong>Revoice a host clip</strong>
        </summary>
        <RevoicePanel />
      </details>

      <details
        className="creator-card live-show-avatar3d-card"
        aria-label="3D avatar clip"
        onToggle={(event) => setShowAvatar3dClip(event.currentTarget.open)}
      >
        <summary>
          <strong>3D avatar clip (needs local avatar-3d worker)</strong>
        </summary>
        {showAvatar3dClip && <Avatar3DClipCard compact />}
      </details>
    </div>
  );
}
