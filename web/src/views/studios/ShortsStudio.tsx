import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addShortsClip,
  analyzeShortsProject,
  clearShortsSuggestions,
  createShortsDubJob,
  createShortsProject,
  importShortsSrtSuggestions,
  deleteShortsClip,
  deleteShortsProject,
  renderShortsClip,
  scribeShortsProject,
  shortsInfo,
  shortsPackUrl,
  shortsProjects,
  transcribeShortsProject,
  updateShortsClip,
  type ShortsClip,
  type ShortsInfo,
  type ShortsProject,
  type ShortsSuggestion,
} from '../../api/shorts';
import type { DubJob } from '../../api/studios';
import { ErasePanel } from '../tools/ErasePanel';
import { RevoicePanel } from './RevoicePanel';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

const DUB_TARGET_LANGUAGES = [
  ['es', 'Spanish'],
  ['fr', 'French'],
  ['de', 'German'],
  ['it', 'Italian'],
  ['pt', 'Portuguese'],
  ['ru', 'Russian'],
  ['ja', 'Japanese'],
  ['ko', 'Korean'],
  ['zh', 'Chinese'],
];

export function ShortsStudio() {
  const [info, setInfo] = useState<ShortsInfo | null>(null);
  const [projects, setProjects] = useState<ShortsProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [media, setMedia] = useState<File | null>(null);
  const [creating, setCreating] = useState(false);
  const [clipTitle, setClipTitle] = useState('');
  const [clipStart, setClipStart] = useState('0');
  const [clipEnd, setClipEnd] = useState('10');
  const [clipCaption, setClipCaption] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [scribing, setScribing] = useState(false);
  const [srtText, setSrtText] = useState('');
  const [importingSrt, setImportingSrt] = useState(false);
  const [editingClipId, setEditingClipId] = useState<string | null>(null);
  const [eClipTitle, setEClipTitle] = useState('');
  const [eClipStart, setEClipStart] = useState('0');
  const [eClipEnd, setEClipEnd] = useState('10');
  const [eClipCaption, setEClipCaption] = useState('');
  const [savingClip, setSavingClip] = useState(false);
  const [copyingSrt, setCopyingSrt] = useState(false);
  const [copiedSrt, setCopiedSrt] = useState(false);
  const [copiedClipList, setCopiedClipList] = useState(false);
  const [dubTarget, setDubTarget] = useState('es');
  const [creatingDub, setCreatingDub] = useState(false);
  const [dubResult, setDubResult] = useState<DubJob | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([shortsInfo().catch(() => null), shortsProjects()])
      .then(([infoData, projectData]) => {
        if (cancelled) return;
        setInfo(infoData);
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

  const selected = useMemo(
    () => projects.find((project) => project.id === selectedId) ?? null,
    [projects, selectedId],
  );
  useEffect(() => {
    setCopiedSrt(false);
    setCopiedClipList(false);
    setDubResult(null);
  }, [selected?.id, selected?.clips]);

  async function handleCreateDub() {
    if (!selected || creatingDub) return;
    setCreatingDub(true);
    setError(null);
    try {
      setDubResult(await createShortsDubJob(selected.id, dubTarget));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreatingDub(false);
    }
  }

  async function handleCopyClipList() {
    if (!selected) return;
    const lines = [`${selected.title} - clip list`, ''];
    if (selected.clips.length === 0) {
      lines.push('No clips yet.');
    } else {
      selected.clips.forEach((clip) => {
        lines.push(
          `${clip.order}. ${clip.start_seconds}s - ${clip.end_seconds}s ${clip.title}${
            clip.caption ? `\nCaption: ${clip.caption}` : ''
          }`,
        );
      });
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedClipList(true);
    } catch {
      setError('Could not copy the clip list to the clipboard.');
    }
  }

  async function handleCopySrt() {
    if (!selected || copyingSrt) return;
    setCopyingSrt(true);
    setError(null);
    try {
      const response = await fetch(selected.srt_url);
      if (!response.ok) {
        throw new Error(`Could not read the captions SRT (${response.status}).`);
      }
      const text = await response.text();
      if (!text.trim()) {
        setError('There are no clip captions to copy yet.');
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

  function replaceProject(updated: ShortsProject) {
    setProjects((previous) =>
      previous.map((project) => (project.id === updated.id ? updated : project)),
    );
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (!media || creating) return;
    setCreating(true);
    setError(null);
    try {
      const project = await createShortsProject({ media, title: title.trim() });
      setProjects((previous) => [project, ...previous]);
      setSelectedId(project.id);
      setTitle('');
      setMedia(null);
      if (fileRef.current) fileRef.current.value = '';
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteProject(projectId: string) {
    setError(null);
    try {
      await deleteShortsProject(projectId);
      const remaining = projects.filter((project) => project.id !== projectId);
      setProjects(remaining);
      if (selectedId === projectId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleAddClip(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || busy || !clipTitle.trim()) return;
    setBusy('add');
    setError(null);
    try {
      const clip = await addShortsClip(selected.id, {
        title: clipTitle.trim(),
        startSeconds: Number(clipStart) || 0,
        endSeconds: Number(clipEnd) || 0,
        caption: clipCaption,
      });
      replaceProject({ ...selected, clips: [...selected.clips, clip] });
      setClipTitle('');
      setClipCaption('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  async function handleTranscribe() {
    if (!selected || transcribing) return;
    setTranscribing(true);
    setError(null);
    try {
      replaceProject(await transcribeShortsProject(selected.id));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setTranscribing(false);
    }
  }

  async function handleScribe() {
    if (!selected || scribing) return;
    setScribing(true);
    setError(null);
    try {
      replaceProject(await scribeShortsProject(selected.id));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setScribing(false);
    }
  }

  async function handleAnalyzeVisuals() {
    if (!selected || analyzing) return;
    setAnalyzing(true);
    setError(null);
    try {
      replaceProject(await analyzeShortsProject(selected.id));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleAddSuggestion(suggestion: ShortsSuggestion) {
    if (!selected || busy) return;
    setBusy(suggestion.id);
    setError(null);
    try {
      const clip = await addShortsClip(selected.id, {
        title: suggestion.title,
        startSeconds: suggestion.start_seconds,
        endSeconds: suggestion.end_seconds,
        caption: suggestion.caption,
        suggestionId: suggestion.id,
      });
      replaceProject({
        ...selected,
        clips: [...selected.clips, clip].sort((a, b) => a.start_seconds - b.start_seconds),
        suggestions: (selected.suggestions ?? []).filter((item) => item.id !== suggestion.id),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  async function handleAddAllSuggestions() {
    if (!selected || busy) return;
    const pending = selected.suggestions ?? [];
    if (pending.length === 0) return;
    setBusy('all-suggestions');
    setError(null);
    try {
      const added = [];
      for (const suggestion of pending) {
        added.push(
          await addShortsClip(selected.id, {
            title: suggestion.title,
            startSeconds: suggestion.start_seconds,
            endSeconds: suggestion.end_seconds,
            caption: suggestion.caption,
            suggestionId: suggestion.id,
          }),
        );
      }
      replaceProject({
        ...selected,
        clips: [...selected.clips, ...added].sort((a, b) => a.start_seconds - b.start_seconds),
        suggestions: [],
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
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
      setError('Paste SRT captions to import');
      return;
    }
    setImportingSrt(true);
    setError(null);
    try {
      replaceProject(await importShortsSrtSuggestions(selected.id, srtText));
      setSrtText('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setImportingSrt(false);
    }
  }

  async function handleClearSuggestions() {
    if (!selected || busy) return;
    setBusy('clear-suggestions');
    setError(null);
    try {
      replaceProject(await clearShortsSuggestions(selected.id));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  async function handleRender(clipId: string) {
    if (!selected || busy) return;
    setBusy(clipId);
    setError(null);
    try {
      const rendered = await renderShortsClip(selected.id, clipId);
      replaceProject({
        ...selected,
        clips: selected.clips.map((clip) => (clip.id === clipId ? rendered : clip)),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  function startEditClip(clip: ShortsClip) {
    setEditingClipId(clip.id);
    setEClipTitle(clip.title);
    setEClipStart(String(clip.start_seconds));
    setEClipEnd(String(clip.end_seconds));
    setEClipCaption(clip.caption);
  }

  async function handleSaveClip(clipId: string) {
    if (!selected || savingClip) return;
    if (!eClipTitle.trim()) return;
    setSavingClip(true);
    setError(null);
    try {
      const updated = await updateShortsClip(selected.id, clipId, {
        title: eClipTitle.trim(),
        startSeconds: Number(eClipStart) || 0,
        endSeconds: Number(eClipEnd) || 0,
        caption: eClipCaption,
      });
      replaceProject({
        ...selected,
        clips: selected.clips
          .map((item) => (item.id === clipId ? updated : item))
          .sort((a, b) => a.start_seconds - b.start_seconds)
          .map((item, index) => ({ ...item, order: index + 1 })),
      });
      setEditingClipId(null);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingClip(false);
    }
  }

  async function handleDeleteClip(clipId: string) {
    if (!selected || busy) return;
    setBusy(clipId);
    setError(null);
    try {
      await deleteShortsClip(selected.id, clipId);
      replaceProject({
        ...selected,
        clips: selected.clips
          .filter((clip) => clip.id !== clipId)
          .map((clip, index) => ({ ...clip, order: index + 1 })),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  function previewClip(clip: { id: string; start_seconds: number; end_seconds: number }) {
    const video = videoRef.current;
    setPreviewingId(clip.id);
    if (!video) return;
    try {
      video.currentTime = clip.start_seconds;
      const promise = video.play();
      if (promise && typeof promise.catch === 'function') void promise.catch(() => undefined);
    } catch {
      // Playback may be blocked in tests or by browser autoplay rules.
    }
  }

  function handleVideoTime() {
    const video = videoRef.current;
    if (!video || !selected || !previewingId) return;
    const clip = selected.clips.find((item) => item.id === previewingId);
    if (!clip) return;
    if (video.currentTime >= clip.end_seconds) {
      video.pause();
      setPreviewingId(null);
    }
  }

  const ffmpegReady = info?.ffmpeg_available ?? selected?.ffmpeg_available ?? false;

  return (
    <div className="studio-page mv-studio">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Shorts / Clip Studio</p>
          <h1>Cut vertical moments from a long clip</h1>
          <p className="studio-lede">
            Upload a long video or audio file, mark the moments worth sharing, write captions and
            export a JSON clip plan and SRT. Rendering a 9:16 MP4 uses local ffmpeg; without it
            rendering is disabled and the plan still exports.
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
      {loading && <p className="field-hint">Opening Shorts Studio…</p>}

      <div className="creator-grid mv-grid">
        <section className="creator-card" aria-label="New shorts project">
          <p className="eyebrow">Step 1</p>
          <h2>Upload a long clip</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Video or audio</span>
              <input
                ref={fileRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime,audio/*"
                onChange={(event) => setMedia(event.target.files?.[0] ?? null)}
              />
              <span className="field-hint">MP4, WebM, MOV, WAV, MP3, M4A or OGG up to 25 MB.</span>
            </label>
            <label className="field">
              <span className="field-label">Project title</span>
              <input
                value={title}
                maxLength={120}
                placeholder="e.g. Long talk"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <div className="creator-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={creating || !media}
              >
                {creating ? 'Uploading locally…' : 'Create project'}
              </button>
              <span className="field-hint">
                {ffmpegReady
                  ? 'Local ffmpeg found: 9:16 rendering is available.'
                  : 'Local ffmpeg not found: clip plans and SRT captions still export.'}
              </span>
            </div>
          </form>
          <p className="eyebrow mv-list-label">Projects</p>
          {projects.length === 0 && !loading ? (
            <p className="field-hint">No projects yet.</p>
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
                    <span>{project.clips.length} clip(s)</span>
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

        <section className="creator-card" aria-label="Add clip marker">
          <p className="eyebrow">Step 2</p>
          <h2>Mark a short moment</h2>
          {selected ? (
            <form className="creator-form" onSubmit={(event) => void handleAddClip(event)}>
              <div className="mv-scene-row">
                <label className="field">
                  <span className="field-label">Start (s)</span>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={clipStart}
                    onChange={(event) => setClipStart(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field-label">End (s)</span>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={clipEnd}
                    onChange={(event) => setClipEnd(event.target.value)}
                  />
                </label>
              </div>
              <label className="field">
                <span className="field-label">Clip title</span>
                <input
                  value={clipTitle}
                  maxLength={120}
                  placeholder="e.g. Opening hook"
                  onChange={(event) => setClipTitle(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Caption</span>
                <textarea
                  rows={2}
                  value={clipCaption}
                  maxLength={500}
                  onChange={(event) => setClipCaption(event.target.value)}
                />
              </label>
              <div className="creator-actions">
                <button
                  type="submit"
                  className="secondary-button"
                  disabled={busy !== null || !clipTitle.trim()}
                >
                  {busy === 'add' ? 'Adding…' : 'Add clip'}
                </button>
              </div>
            </form>
          ) : (
            <p className="field-hint">Create or pick a project to add clips.</p>
          )}
          {selected && <p className="creator-note">{selected.note}</p>}
        </section>
      </div>

      {selected && (
        <section className="mv-board" aria-label="Shorts workspace">
          <div className="mv-board-head">
            <div>
              <p className="eyebrow">Step 3 · Clips</p>
              <h2>{selected.title}</h2>
              <p className="field-hint">
                {selected.clips.length} clip(s) · {selected.label} ·{' '}
                {selected.ffmpeg_available ? 'ffmpeg ready' : 'ffmpeg not found'}
              </p>
            </div>
            <div className="mv-board-actions">
              <button
                type="button"
                className="primary-button"
                disabled={transcribing}
                onClick={() => void handleTranscribe()}
              >
                {transcribing ? 'Transcribing locally…' : 'Transcribe & suggest clips'}
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={analyzing}
                onClick={() => void handleAnalyzeVisuals()}
              >
                {analyzing ? 'Analyzing visuals…' : 'Analyze visuals (Look)'}
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={scribing}
                onClick={() => void handleScribe()}
              >
                {scribing ? 'Labeling chapters…' : 'Label speakers & chapters'}
              </button>
              <a className="secondary-button" href={selected.plan_url} download>
                Download clip plan JSON
              </a>
              <a className="secondary-button" href={selected.srt_url} download>
                Download captions SRT
              </a>
              <a
                className="secondary-button"
                href={`/api/shorts/projects/${encodeURIComponent(selected.id)}/export?format=csv`}
                download={`${selected.id}-clips.csv`}
              >
                Download clips CSV
              </a>
              <button
                type="button"
                className="secondary-button"
                disabled={copyingSrt}
                onClick={() => void handleCopySrt()}
              >
                {copiedSrt ? 'Captions SRT copied' : 'Copy captions SRT'}
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={() => void handleCopyClipList()}
              >
                {copiedClipList ? 'Clip list copied' : 'Copy clip list'}
              </button>
            </div>
          </div>
          {selected.media_media_type.startsWith('video/') ? (
            <video
              ref={videoRef}
              className="look-video"
              controls
              src={selected.media_url}
              aria-label={`Source video: ${selected.title}`}
              onTimeUpdate={handleVideoTime}
            />
          ) : (
            <audio
              className="mv-song-audio"
              controls
              src={selected.media_url}
              aria-label={`Source audio: ${selected.title}`}
            />
          )}
          <div className="creator-form">
            <label className="field">
              <span className="field-label">Choose SRT file (optional)</span>
              <input
                type="file"
                accept=".srt,text/plain"
                onChange={(event) => handleSrtFile(event.target.files?.[0] ?? null)}
              />
            </label>
            <label className="field">
              <span className="field-label">SRT captions</span>
              <textarea
                rows={3}
                value={srtText}
                placeholder={'1\n00:00:02,000 --> 00:00:06,000\nWe agreed to launch on Friday.'}
                onChange={(event) => setSrtText(event.target.value)}
              />
            </label>
            <p className="field-hint">
              Paste SRT captions to replace pending suggestions with timestamped clip ideas;
              review them and add clips explicitly.
            </p>
            <div className="creator-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={importingSrt || !srtText.trim()}
                onClick={() => void handleImportSrt()}
              >
                {importingSrt ? 'Importing...' : 'Import SRT suggestions'}
              </button>
            </div>
          </div>
          {selected.visual_analysis_note && (
            <p className="field-hint">{selected.visual_analysis_note}</p>
          )}
          {(selected.chapters ?? []).length > 0 && (
            <div className="clean-result" aria-label="Shorts scribe chapters">
              <strong>Speakers &amp; chapters</strong>
              {(selected.speakers ?? []).length > 0 && (
                <div className="creator-actions">
                  {(selected.speakers ?? []).map((speaker) => (
                    <span key={speaker} className="imagine-badge">
                      {speaker}
                    </span>
                  ))}
                </div>
              )}
              <ul className="tt-log">
                {(selected.chapters ?? []).map((chapter) => (
                  <li key={chapter.order}>
                    <strong>
                      {chapter.order}. {chapter.title}
                    </strong>{' '}
                    — {chapter.summary}
                  </li>
                ))}
              </ul>
              {selected.scribe?.note && <p className="creator-note">{selected.scribe.note}</p>}
            </div>
          )}
          {(selected.suggestions ?? []).length > 0 && (
            <div className="clean-result">
              <div className="mv-scene-head">
                <strong>Suggested moments (estimated timing — adjust after listening)</strong>
                <div className="creator-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={busy !== null}
                    onClick={() => void handleAddAllSuggestions()}
                  >
                    {busy === 'all-suggestions' ? 'Adding…' : 'Add all as clips'}
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={busy !== null}
                    onClick={() => void handleClearSuggestions()}
                  >
                    {busy === 'clear-suggestions' ? 'Clearing…' : 'Dismiss suggestions'}
                  </button>
                </div>
              </div>
              {(selected.suggestions ?? []).length > 0 && selected.transcript && (
                <p className="field-hint">
                  Local transcript ({selected.transcript_language || 'auto'}): {selected.transcript}
                </p>
              )}
              <div className="mv-scene-grid">
                {(selected.suggestions ?? []).map((suggestion) => (
                  <article key={suggestion.id} className="clean-result ad-cue">
                    <strong>{suggestion.title}</strong>
                    <p className="field-hint">
                      {suggestion.start_seconds}s – {suggestion.end_seconds}s
                    </p>
                    <p className="mv-scene-lyrics">{suggestion.caption}</p>
                    <div className="creator-actions">
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={busy !== null}
                        onClick={() => void handleAddSuggestion(suggestion)}
                      >
                        {busy === suggestion.id ? 'Adding…' : 'Add as clip'}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}
          <div className="creator-form">
            <h3>Share &amp; Dub pack</h3>
            <p className="field-hint">
              Download one JSON share pack with clips, captions SRT, transcript and dub script.
              Transcript and captions can be used as a dub script in Dub Studio.
            </p>
            <div className="mv-scene-row">
              <label className="field" style={{ maxWidth: 260 }}>
                <span className="field-label">Target language</span>
                <select
                  aria-label="Dub target language"
                  value={dubTarget}
                  onChange={(event) => setDubTarget(event.target.value)}
                >
                  {DUB_TARGET_LANGUAGES.map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="creator-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={creatingDub}
                onClick={() => void handleCreateDub()}
              >
                {creatingDub ? 'Creating dub job...' : 'Create dub job'}
              </button>
              <a
                className="secondary-button"
                href={shortsPackUrl(selected.id)}
                download
              >
                Download share pack (JSON)
              </a>
              <Link className="secondary-button" to="/studios/dub">
                Open Dub Studio
              </Link>
            </div>
            {dubResult && (
              <div className="clean-result" role="status" aria-label="Dub job result">
                <strong>Dub job created: {dubResult.title}</strong>
                <p className="field-hint">
                  {dubResult.source_language_title} to {dubResult.target_language_title} -{' '}
                  {dubResult.translation_mode}
                </p>
                <p className="field-hint">{dubResult.note}</p>
                <Link className="text-button" to="/studios/dub">
                  Open dub job in Dub Studio
                </Link>
              </div>
            )}
          </div>
          {selected.clips.length === 0 ? (
            <p className="field-hint">No clips yet. Mark the first moment above.</p>
          ) : (
            <div className="mv-scene-grid">
              {selected.clips.map((clip) => (
                <article key={clip.id} className="clean-result ad-cue" data-clip={clip.id}>
                  <strong>
                    {clip.order}. {clip.title}
                  </strong>
                  <p className="field-hint">
                    {clip.start_seconds}s – {clip.end_seconds}s
                  </p>
                  {editingClipId === clip.id ? (
                    <div className="creator-form">
                      <label className="field">
                        <span className="field-label">Clip title</span>
                        <input
                          value={eClipTitle}
                          maxLength={120}
                          onChange={(event) => setEClipTitle(event.target.value)}
                        />
                      </label>
                      <div className="mv-scene-row">
                        <label className="field">
                          <span className="field-label">Start (s)</span>
                          <input
                            type="number"
                            min={0}
                            step={0.5}
                            value={eClipStart}
                            onChange={(event) => setEClipStart(event.target.value)}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">End (s)</span>
                          <input
                            type="number"
                            min={0}
                            step={0.5}
                            value={eClipEnd}
                            onChange={(event) => setEClipEnd(event.target.value)}
                          />
                        </label>
                      </div>
                      <label className="field">
                        <span className="field-label">Caption</span>
                        <textarea
                          rows={2}
                          value={eClipCaption}
                          maxLength={500}
                          onChange={(event) => setEClipCaption(event.target.value)}
                        />
                      </label>
                      <div className="creator-actions">
                        <button
                          type="button"
                          className="primary-button"
                          disabled={savingClip || !eClipTitle.trim()}
                          onClick={() => void handleSaveClip(clip.id)}
                        >
                          {savingClip ? 'Saving...' : 'Save clip'}
                        </button>
                        <button
                          type="button"
                          className="text-button"
                          disabled={savingClip}
                          onClick={() => setEditingClipId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                  {clip.caption && <p className="mv-scene-lyrics">{clip.caption}</p>}
                  <div className="creator-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={busy !== null}
                      onClick={() => startEditClip(clip)}
                    >
                      Edit clip
                    </button>
                    {selected.media_media_type.startsWith('video/') && (
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => previewClip(clip)}
                      >
                        {previewingId === clip.id ? 'Playing preview…' : 'Preview clip'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="primary-button"
                      disabled={busy !== null || !ffmpegReady}
                      onClick={() => void handleRender(clip.id)}
                    >
                      {busy === clip.id
                        ? 'Rendering…'
                        : clip.rendered
                          ? 'Render again'
                          : 'Render 9:16 clip'}
                    </button>
                    {clip.rendered && (
                      <a className="text-button" href={clip.render_url} download>
                        Download MP4
                      </a>
                    )}
                    <button
                      type="button"
                      className="text-button"
                      disabled={busy !== null}
                      onClick={() => void handleDeleteClip(clip.id)}
                    >
                      Remove
                    </button>
                  </div>
                    </>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      <details className="creator-card shorts-revoice-card" aria-label="Revoice a short clip">
        <summary>
          <strong>Revoice a short clip</strong>
        </summary>
        <RevoicePanel />
      </details>

      <details className="creator-card shorts-erase-card" aria-label="Remove an object from a clip">
        <summary>
          <strong>Remove an object from a clip</strong>
        </summary>
        <ErasePanel compact />
      </details>
    </div>
  );
}
