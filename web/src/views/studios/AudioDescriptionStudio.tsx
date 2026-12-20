import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addAudioDescriptionCue,
  audioDescriptionInfo,
  audioDescriptionProject,
  audioDescriptionProjects,
  createAudioDescriptionProject,
  deleteAudioDescriptionCue,
  deleteAudioDescriptionProject,
  draftAudioDescriptionCues,
  importAudioDescriptionSrt,
  muxAudioDescriptionNarration,
  renderAudioDescriptionNarration,
  scanAudioDescriptionProject,
  scribeAudioDescriptionProject,
  updateAudioDescriptionCue,
  updateAudioDescriptionProject,
  type AudioDescriptionCue,
  type AudioDescriptionInfo,
  type AudioDescriptionProject,
} from '../../api/audioDescription';
import { useLocalVoices } from '../../state/useLocalVoices';
import { ScribeSummary } from './ScribeSummary';

const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
const MAX_VIDEO_BYTES = 25 * 1024 * 1024;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function CueCard({
  projectId,
  cue,
  onUpdated,
  onDeleted,
  onError,
  onPreview,
  onCurrentTime,
}: {
  projectId: string;
  cue: AudioDescriptionCue;
  onUpdated: (cue: AudioDescriptionCue) => void;
  onDeleted: (cueId: string) => void;
  onError: (message: string) => void;
  onPreview: (seconds: number) => void;
  onCurrentTime: () => number;
}) {
  const [start, setStart] = useState(String(cue.start_seconds));
  const [end, setEnd] = useState(String(cue.end_seconds));
  const [text, setText] = useState(cue.text);
  const [busy, setBusy] = useState(false);

  function captureCueTime(target: 'start' | 'end') {
    const seconds = Math.round(Math.max(0, onCurrentTime()) * 10) / 10;
    const value = String(seconds);
    if (target === 'start') {
      setStart(value);
      if ((Number(end) || 0) <= seconds) {
        setEnd(String(Math.round((seconds + 3) * 10) / 10));
      }
    } else {
      setEnd(value);
    }
  }

  async function handleSave() {
    if (busy) return;
    setBusy(true);
    try {
      const saved = await updateAudioDescriptionCue(projectId, cue.id, {
        startSeconds: Number(start) || 0,
        endSeconds: Number(end) || 0,
        text: text.trim(),
      });
      onUpdated(saved);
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
      await deleteAudioDescriptionCue(projectId, cue.id);
      onDeleted(cue.id);
    } catch (caught) {
      onError(errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <article className="clean-result ad-cue" data-cue={cue.id}>
      <div className="mv-scene-row">
        <label className="field">
          <span className="field-label">Start (s)</span>
          <input
            type="number"
            min={0}
            step={0.5}
            value={start}
            onChange={(event) => setStart(event.target.value)}
          />
          <button
            type="button"
            className="text-button"
            aria-label="Use current video time as cue start"
            onClick={() => captureCueTime('start')}
          >
            Use current time
          </button>
        </label>
        <label className="field">
          <span className="field-label">End (s)</span>
          <input
            type="number"
            min={0}
            step={0.5}
            value={end}
            onChange={(event) => setEnd(event.target.value)}
          />
          <button
            type="button"
            className="text-button"
            aria-label="Use current video time as cue end"
            onClick={() => captureCueTime('end')}
          >
            Use current time
          </button>
        </label>
        <span className="field-hint">Cue {cue.order}</span>
        <button
          type="button"
          className="text-button"
          onClick={() => onPreview(cue.start_seconds)}
        >
          Preview at start
        </button>
      </div>
      <label className="field">
        <span className="field-label">Description</span>
        <textarea
          rows={2}
          value={text}
          maxLength={1000}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <div className="creator-actions">
        <button
          type="button"
          className="secondary-button"
          disabled={busy}
          onClick={() => void handleSave()}
        >
          {busy ? 'Saving…' : 'Save cue'}
        </button>
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={() => void handleDelete()}
        >
          Remove cue
        </button>
      </div>
    </article>
  );
}

export function AudioDescriptionStudio() {
  const { voices, voiceId, setVoiceId } = useLocalVoices();
  const [info, setInfo] = useState<AudioDescriptionInfo | null>(null);
  const [projects, setProjects] = useState<AudioDescriptionProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [muxing, setMuxing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [video, setVideo] = useState<File | null>(null);
  const [creating, setCreating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [cueStart, setCueStart] = useState('1');
  const [cueEnd, setCueEnd] = useState('4');
  const [cueText, setCueText] = useState('');
  const [addingCue, setAddingCue] = useState(false);
  const [srtText, setSrtText] = useState('');
  const [srtAppend, setSrtAppend] = useState(true);
  const [importingSrt, setImportingSrt] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [eTitle, setETitle] = useState('');
  const [savingTitle, setSavingTitle] = useState(false);
  const [copyingSrt, setCopyingSrt] = useState(false);
  const [copiedSrt, setCopiedSrt] = useState(false);
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [scanReplace, setScanReplace] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scribing, setScribing] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([audioDescriptionInfo().catch(() => null), audioDescriptionProjects()])
      .then(([infoData, data]) => {
        if (cancelled) return;
        setInfo(infoData);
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

  function chooseVideo(file: File | null) {
    setError(null);
    if (!file) {
      setVideo(null);
      return;
    }
    if (file.type && !VIDEO_TYPES.includes(file.type)) {
      setError('Choose an MP4, WebM or MOV video.');
      setVideo(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      setError('That video is larger than 25 MB. Choose a smaller one.');
      setVideo(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setVideo(file);
  }

  function clearVideo() {
    setVideo(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function replaceProject(updated: AudioDescriptionProject) {
    setProjects((previous) =>
      previous.map((project) => (project.id === updated.id ? updated : project)),
    );
  }

  async function refreshProject(projectId: string) {
    replaceProject(await audioDescriptionProject(projectId));
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (!video || creating) return;
    setCreating(true);
    setError(null);
    try {
      const project = await createAudioDescriptionProject({
        video,
        title: title.trim(),
      });
      setProjects((previous) => [project, ...previous]);
      setSelectedId(project.id);
      setTitle('');
      clearVideo();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteProject(projectId: string) {
    setError(null);
    try {
      await deleteAudioDescriptionProject(projectId);
      const remaining = projects.filter((project) => project.id !== projectId);
      setProjects(remaining);
      if (selectedId === projectId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleAddCue(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || addingCue || !cueText.trim()) return;
    setAddingCue(true);
    setError(null);
    try {
      await addAudioDescriptionCue(selected.id, {
        startSeconds: Number(cueStart) || 0,
        endSeconds: Number(cueEnd) || 0,
        text: cueText.trim(),
      });
      setCueText('');
      await refreshProject(selected.id);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAddingCue(false);
    }
  }

  async function handleScribe() {
    if (!selected || scribing) return;
    setScribing(true);
    setError(null);
    try {
      replaceProject(await scribeAudioDescriptionProject(selected.id));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setScribing(false);
    }
  }

  async function handleDraftCues() {
    if (!selected || drafting) return;
    setDrafting(true);
    setError(null);
    try {
      replaceProject(await draftAudioDescriptionCues(selected.id));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setDrafting(false);
    }
  }

  function captureVideoTime(target: 'start' | 'end') {
    const video = videoRef.current;
    if (!video) return;
    const seconds = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const value = Math.round(seconds * 10) / 10;
    if (target === 'start') {
      setCueStart(String(value));
      if ((Number(cueEnd) || 0) <= value) {
        setCueEnd(String(Math.round((value + 3) * 10) / 10));
      }
    } else {
      setCueEnd(String(value));
    }
  }

  function previewVideoAt(seconds: number) {
    const video = videoRef.current;
    if (!video) return;
    try {
      video.currentTime = seconds;
      const promise = video.play();
      if (promise && typeof promise.catch === 'function') void promise.catch(() => undefined);
    } catch {
      // Playback may be blocked in tests or by browser autoplay rules.
    }
  }

  function handleSrtFile(file: File | null) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setSrtText(String(reader.result ?? ''));
    reader.onerror = () => setError('Could not read that SRT file.');
    reader.readAsText(file);
  }

  async function handleImportSrt() {
    if (!selected || importingSrt) return;
    if (!srtText.trim()) {
      setError('Paste SRT subtitle text to import');
      return;
    }
    setImportingSrt(true);
    setError(null);
    try {
      const updated = await importAudioDescriptionSrt(selected.id, srtText, srtAppend);
      replaceProject(updated);
      setSrtText('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setImportingSrt(false);
    }
  }

  function startRename() {
    if (!selected) return;
    setRenaming(true);
    setETitle(selected.title);
  }

  useEffect(() => {
    setCopiedSrt(false);
  }, [selected?.id]);

  async function handleCopySrt() {
    if (!selected || copyingSrt) return;
    setCopyingSrt(true);
    setError(null);
    try {
      const response = await fetch(selected.srt_url);
      if (!response.ok) {
        throw new Error(`Could not read the SRT file (${response.status}).`);
      }
      const text = await response.text();
      if (!text.trim()) {
        setError('There are no description cues to copy yet.');
        return;
      }
      await navigator.clipboard.writeText(text);
      setCopiedSrt(true);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCopyingSrt(false);
    }
  }

  async function handleSaveTitle() {
    if (!selected || savingTitle) return;
    if (!eTitle.trim()) return;
    setSavingTitle(true);
    setError(null);
    try {
      replaceProject(
        await updateAudioDescriptionProject(selected.id, { title: eTitle.trim() }),
      );
      setRenaming(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingTitle(false);
    }
  }

  async function handleScan() {
    if (!selected || !scanFile || scanning) return;
    setScanning(true);
    setError(null);
    try {
      const updated = await scanAudioDescriptionProject(selected.id, scanFile, scanReplace);
      replaceProject(updated);
      setScanFile(null);
      setScanReplace(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setScanning(false);
    }
  }

  async function handleNarration() {
    if (!selected || rendering || selected.cues.length === 0) return;
    setRendering(true);
    setError(null);
    try {
      const updated = await renderAudioDescriptionNarration(selected.id, {
        language: 'en',
        voiceId,
      });
      replaceProject(updated);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setRendering(false);
    }
  }

  async function handleMux() {
    if (!selected || muxing || !selected.narration_ready) return;
    setMuxing(true);
    setError(null);
    try {
      replaceProject(await muxAudioDescriptionNarration(selected.id));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setMuxing(false);
    }
  }

  function handleCueUpdated(cue: AudioDescriptionCue) {
    if (!selected) return;
    const cues = selected.cues
      .map((item) => (item.id === cue.id ? cue : item))
      .sort((a, b) => a.start_seconds - b.start_seconds)
      .map((item, index) => ({ ...item, order: index + 1 }));
    replaceProject({ ...selected, cues });
  }

  function handleCueDeleted(cueId: string) {
    if (!selected) return;
    const cues = selected.cues
      .filter((item) => item.id !== cueId)
      .map((item, index) => ({ ...item, order: index + 1 }));
    replaceProject({ ...selected, cues });
  }

  return (
    <div className="studio-page mv-studio">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Audio Description Studio</p>
          <h1>Describe a film for listeners</h1>
          <p className="studio-lede">
            Upload a video, write timed audio description cues, export an SRT file and synthesize
            a local narration track with the local TTS voice. Everything stays on this machine.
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
      {loading && <p className="field-hint">Opening Audio Description Studio…</p>}

      <div className="creator-grid mv-grid">
        <section className="creator-card" aria-label="New audio description project">
          <p className="eyebrow">Step 1</p>
          <h2>Upload a video</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Video</span>
              <input
                ref={fileInputRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                onChange={(event) => chooseVideo(event.target.files?.[0] ?? null)}
              />
              {video && (
                <span className="field-hint">
                  {video.name}{' '}
                  <button type="button" className="text-button" onClick={clearVideo}>
                    Remove
                  </button>
                </span>
              )}
              <span className="field-hint">MP4, WebM or MOV up to 25 MB.</span>
            </label>
            <label className="field">
              <span className="field-label">Project title</span>
              <input
                type="text"
                value={title}
                maxLength={120}
                placeholder="e.g. Garden film"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <div className="creator-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={creating || !video}
              >
                {creating ? 'Uploading locally…' : 'Create project'}
              </button>
            </div>
          </form>

          <p className="eyebrow mv-list-label">Projects</p>
          {projects.length === 0 && !loading ? (
            <p className="field-hint">No projects yet. Upload a video above.</p>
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
                      {project.cues.length} cue{project.cues.length === 1 ? '' : 's'} ·{' '}
                      {project.narration_ready ? 'Narration ready' : 'Draft'}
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

        <section className="creator-card" aria-label="Add description cue">
          <p className="eyebrow">Step 2</p>
          <h2>Write timed descriptions</h2>
          {selected ? (
            <form className="creator-form" onSubmit={(event) => void handleAddCue(event)}>
              <div className="mv-scene-row">
                <label className="field">
                  <span className="field-label">Start (s)</span>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={cueStart}
                    onChange={(event) => setCueStart(event.target.value)}
                  />
                  <button
                    type="button"
                    className="text-button"
                    aria-label="Use current video time as start"
                    onClick={() => captureVideoTime('start')}
                  >
                    Use current time
                  </button>
                </label>
                <label className="field">
                  <span className="field-label">End (s)</span>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={cueEnd}
                    onChange={(event) => setCueEnd(event.target.value)}
                  />
                  <button
                    type="button"
                    className="text-button"
                    aria-label="Use current video time as end"
                    onClick={() => captureVideoTime('end')}
                  >
                    Use current time
                  </button>
                </label>
              </div>
              <label className="field">
                <span className="field-label">Description text</span>
                <textarea
                  rows={3}
                  value={cueText}
                  maxLength={1000}
                  placeholder="What should a listener know at this moment?"
                  onChange={(event) => setCueText(event.target.value)}
                />
              </label>
              <div className="creator-actions">
                <button
                  type="submit"
                  className="secondary-button"
                  disabled={addingCue || !cueText.trim()}
                >
                  {addingCue ? 'Adding…' : 'Add cue'}
                </button>
              </div>
            </form>
          ) : (
            <p className="field-hint">Create or pick a project to add cues.</p>
          )}
          {selected && (
            <div className="creator-form">
              <h3>Draft from visuals</h3>
              <p className="field-hint">
                Sample local frames with Look to draft timed description cues. Requires local
                ffmpeg; review and edit each cue before generating narration.
              </p>
              <div className="creator-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={drafting}
                  onClick={() => void handleDraftCues()}
                >
                  {drafting ? 'Drafting cues…' : 'Draft cues with Look'}
                </button>
              </div>
            </div>
          )}
          {selected && (
            <div className="creator-form">
              <h3>Import SRT</h3>
              <label className="field">
                <span className="field-label">Choose SRT file (optional)</span>
                <input
                  type="file"
                  accept=".srt,text/plain"
                  onChange={(event) => handleSrtFile(event.target.files?.[0] ?? null)}
                />
              </label>
              <label className="field">
                <span className="field-label">SRT subtitles</span>
                <textarea
                  rows={5}
                  value={srtText}
                  placeholder={'1\n00:00:01,000 --> 00:00:04,000\nMorning light over the garden.'}
                  onChange={(event) => setSrtText(event.target.value)}
                />
              </label>
              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={srtAppend}
                  onChange={(event) => setSrtAppend(event.target.checked)}
                />
                Append to existing cues (unchecked replaces all cues)
              </label>
              <div className="creator-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={importingSrt || !srtText.trim()}
                  onClick={() => void handleImportSrt()}
                >
                  {importingSrt ? 'Importing...' : 'Import SRT cues'}
                </button>
              </div>
            </div>
          )}
          {selected && (
            <div className="creator-form">
              <h3>Scan a document</h3>
              <label className="field">
                <span className="field-label">Description document</span>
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
                Replace existing project notes with scanned text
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
                <div className="clean-result" aria-label="Audio Description scan preview">
                  <p className="field-hint">
                    Scanned {selected.scan.filename}: {selected.scan.chars} chars -{' '}
                    {selected.scan.words} words.{' '}
                    {selected.scan.updated_notes
                      ? 'Updated the project notes.'
                      : 'Kept the existing project notes.'}{' '}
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
        <>
          <section className="mv-board" aria-label="Audio description workspace">
            <div className="mv-board-head">
              <div>
                <p className="eyebrow">Step 3 · Video and cues</p>
                <h2>{selected.title}</h2>
                <p className="field-hint">
                  {selected.cues.length} cue{selected.cues.length === 1 ? '' : 's'} ·{' '}
                  {selected.label} · local-only
                </p>
              </div>
              <div className="mv-board-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={
                    scribing ||
                    (selected.cues.length === 0 && !(selected.notes ?? '').trim())
                  }
                  onClick={() => void handleScribe()}
                >
                  {scribing ? 'Labeling speakers...' : 'Label speakers & chapters'}
                </button>
                <button
                  type="button"
                  className="primary-button"
                  disabled={rendering || selected.cues.length === 0}
                  onClick={() => void handleNarration()}
                >
                  {rendering ? 'Synthesizing locally…' : 'Generate narration'}
                </button>
                <a
                  className="secondary-button"
                  href={selected.srt_url}
                  download={`${selected.id}-descriptions.srt`}
                >
                  Download SRT
                </a>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={copyingSrt}
                  onClick={() => void handleCopySrt()}
                >
                  {copiedSrt ? 'SRT copied' : 'Copy SRT'}
                </button>
                <a
                  className="secondary-button"
                  href={`/api/audio-description/projects/${encodeURIComponent(selected.id)}/export?format=pdf`}
                  download={`${selected.id}-cue-sheet.pdf`}
                >
                  Download cue sheet PDF
                </a>
                <a
                  className="secondary-button"
                  href={`/api/audio-description/projects/${encodeURIComponent(selected.id)}/export?format=json`}
                  download={`${selected.id}-description.json`}
                >
                  Download project JSON
                </a>
                <a
                  className="secondary-button"
                  href={`/api/audio-description/projects/${encodeURIComponent(selected.id)}/export?format=csv`}
                  download={`${selected.id}-descriptions.csv`}
                >
                  Download cues CSV
                </a>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={renaming}
                  onClick={startRename}
                >
                  Rename project
                </button>
              </div>
            </div>
            {selected.draft_note && <p className="field-hint">{selected.draft_note}</p>}
            {selected.scribe && (
              <ScribeSummary result={selected.scribe} label="Audio Description scribe" />
            )}
            {renaming && (
              <div className="creator-form">
                <label className="field">
                  <span className="field-label">Project title</span>
                  <input
                    value={eTitle}
                    maxLength={120}
                    onChange={(event) => setETitle(event.target.value)}
                  />
                </label>
                <div className="creator-actions">
                  <button
                    type="button"
                    className="primary-button"
                    disabled={savingTitle || !eTitle.trim()}
                    onClick={() => void handleSaveTitle()}
                  >
                    {savingTitle ? 'Saving...' : 'Save title'}
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    disabled={savingTitle}
                    onClick={() => setRenaming(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
            <label className="field" style={{ maxWidth: 320 }}>
              <span className="field-label">Narration voice (local TTS)</span>
              <select value={voiceId} onChange={(event) => setVoiceId(event.target.value)}>
                {voices.length === 0 ? (
                  <option value="default">Default voice</option>
                ) : (
                  voices.map((voice) => (
                    <option key={voice.id} value={voice.id}>
                      {voice.name}
                    </option>
                  ))
                )}
              </select>
            </label>
            <div className="archive-compare">
              <figure className="archive-single">
                <figcaption className="field-label">Video on this machine</figcaption>
                <video
                  ref={videoRef}
                  className="look-video"
                  controls
                  src={selected.video_url}
                  aria-label={`Video: ${selected.title}`}
                />
              </figure>
              <div className="clean-result">
                <span className="field-label">Generated narration</span>
                {selected.narration_ready ? (
                  <>
                    <audio
                      controls
                      src={selected.narration_url}
                      aria-label={`Narration track: ${selected.title}`}
                    />
                    <p className="field-hint">
                      {selected.narration_duration_seconds}s ·{' '}
                      {Math.max(1, Math.round(selected.narration_bytes / 1024))} KB · voice{' '}
                      {selected.narration_voice_id}
                    </p>
                    <p className="field-hint">{selected.narration_note}</p>
                    <a
                      className="text-button"
                      href={selected.narration_url}
                      download={`${selected.id}-narration.wav`}
                    >
                      Download narration WAV
                    </a>
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={muxing || !info?.ffmpeg_available}
                      onClick={() => void handleMux()}
                    >
                      {muxing ? 'Muxing locally…' : 'Mux narration into MP4'}
                    </button>
                    <p className="field-hint">
                      {info?.ffmpeg_available
                        ? 'Local ffmpeg is available: mux the narration track into an MP4.'
                        : 'Local ffmpeg was not found, so muxing into an MP4 is disabled; the narration WAV and SRT still work.'}
                    </p>
                    {selected.muxed_ready && (
                      <div className="clean-result">
                        <span className="field-label">Muxed described video</span>
                        <video
                          className="look-video"
                          controls
                          src={selected.muxed_url}
                          aria-label={`Muxed described video: ${selected.title}`}
                        />
                        <p className="field-hint">{selected.muxed_note}</p>
                        <a
                          className="text-button"
                          href={selected.muxed_url}
                          download={`${selected.id}-described.mp4`}
                        >
                          Download described MP4
                        </a>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="field-hint">
                    Add at least one cue, then generate the local narration track.
                  </p>
                )}
              </div>
            </div>
          </section>

          <section className="mv-board" aria-label="Description cues">
            <div className="mv-board-head">
              <h2>Cues</h2>
            </div>
            {selected.cues.length === 0 ? (
              <p className="field-hint">No cues yet. Add the first description above.</p>
            ) : (
              <div className="mv-scene-grid">
                {selected.cues.map((cue) => (
                  <CueCard
                    key={cue.id}
                    projectId={selected.id}
                    cue={cue}
                    onUpdated={handleCueUpdated}
                    onDeleted={handleCueDeleted}
                    onError={setError}
                    onPreview={previewVideoAt}
                    onCurrentTime={() => videoRef.current?.currentTime ?? 0}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
