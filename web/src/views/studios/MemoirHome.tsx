import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  createMemoirExportJob,
  deleteMemoirSession,
  downloadMemoirExport,
  memoirExportJob,
  memoirPrompts,
  memoirSessions,
  reorderMemoirSessions,
  type MemoirExportJob,
  type MemoirPrompts,
  type MemoirSession,
} from '../../api/studios';
import { formatChapterDate, formatDuration, triggerBlobDownload } from './utils';

const TRANSCRIPT_LABEL: Record<string, string> = {
  none: 'Transcript: none',
  typed: 'Transcript: typed',
  transcribed: 'Transcript: transcribed',
};

const EXPORT_OPTIONS = [
  { format: 'zip', label: 'Audiobook pack (ZIP)' },
  { format: 'pdf', label: 'PDF book' },
  { format: 'md', label: 'Markdown' },
  { format: 'html', label: 'HTML' },
];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function MemoirHome() {
  const [prompts, setPrompts] = useState<MemoirPrompts | null>(null);
  const [sessions, setSessions] = useState<MemoirSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [exportJob, setExportJob] = useState<MemoirExportJob | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [promptData, sessionData] = await Promise.all([memoirPrompts(), memoirSessions()]);
      setPrompts(promptData);
      setSessions(sessionData.sessions);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const ordered = [...sessions].sort((a, b) => a.order - b.order);

  async function moveChapter(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= ordered.length) return;
    const next = [...ordered];
    [next[index], next[target]] = [next[target], next[index]];
    setBusyId(next[target].id);
    setError(null);
    try {
      const result = await reorderMemoirSessions(next.map((item) => item.id));
      setSessions(result.sessions);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  }

  async function removeChapter(session: MemoirSession) {
    setBusyId(session.id);
    setError(null);
    try {
      await deleteMemoirSession(session.id);
      setSessions((previous) => previous.filter((item) => item.id !== session.id));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  }

  async function startExport(format: string) {
    if (exporting) return;
    setExporting(true);
    setExportError(null);
    setExportMessage(null);
    setExportJob(null);
    try {
      let job = await createMemoirExportJob(format);
      setExportJob(job);
      const deadline = Date.now() + 30000;
      while (job.status === 'queued' && Date.now() < deadline) {
        await new Promise((resolve) => window.setTimeout(resolve, 250));
        job = await memoirExportJob(job.id);
        setExportJob(job);
      }
      if (job.status === 'ready') {
        const file = await downloadMemoirExport(job);
        triggerBlobDownload(file.blob, file.filename);
        setExportMessage(`Export ready — ${file.filename} is downloading.`);
      } else if (job.status === 'failed') {
        setExportError(job.error || 'The export could not be prepared.');
      } else {
        setExportError('The export is taking longer than expected. Try again in a moment.');
      }
    } catch (caught) {
      setExportError(errorMessage(caught));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="memoir-shelf">
      <div className="studios-breadcrumb">
        <Link to="/studios">← All studios</Link>
      </div>
      <header className="studios-view-head">
        <p className="eyebrow">Memoir Studio</p>
        <h1>Your memoir book</h1>
        <p className="studios-shelf-sub">
          Real recordings come first. Type instead whenever you like, add a photo and caption, and
          share one chapter read-only with family.
        </p>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <section className="memoir-prompt-card" aria-label="Weekly prompt">
        <div>
          <p className="eyebrow">This week&apos;s prompt</p>
          <h2>{prompts ? prompts.prompt : loading ? 'Loading prompt…' : 'What is a memory you want to keep?'}</h2>
          {prompts && (
            <p className="field-hint">
              Prompt {prompts.index} of {prompts.total} · {prompts.week}
            </p>
          )}
        </div>
        <div className="persona-action-row">
          <Link
            className="ui-button ui-button-primary"
            to="/studios/memoir/record"
            state={prompts ? { prompt: prompts.prompt } : undefined}
          >
            Record this prompt
          </Link>
          <Link
            className="ui-button ui-button-secondary"
            to="/studios/memoir/record?mode=type"
            state={prompts ? { prompt: prompts.prompt } : undefined}
          >
            Type instead
          </Link>
        </div>
      </section>

      <section className="memoir-chapters" aria-label="Chapters">
        <div className="memoir-section-head">
          <div>
            <p className="eyebrow">Table of contents</p>
            <h2>Chapters</h2>
          </div>
          {ordered.length > 0 && (
            <Link className="ui-button ui-button-secondary" to="/studios/memoir/record">
              Add a chapter
            </Link>
          )}
        </div>
        {loading ? (
          <p className="field-hint">Opening your book…</p>
        ) : ordered.length === 0 ? (
          <div className="memoir-empty">
            <h3>Your book starts with one story.</h3>
            <p>
              Pick the weekly prompt, or type a memory you want to keep. Nothing is shared until you
              create a family link for a chapter.
            </p>
            <div className="persona-action-row">
              <Link className="ui-button ui-button-primary" to="/studios/memoir/record">
                Record your first memory
              </Link>
              <Link
                className="ui-button ui-button-secondary"
                to="/studios/memoir/record?mode=type"
              >
                Type instead
              </Link>
            </div>
          </div>
        ) : (
          <ol className="memoir-toc">
            {ordered.map((chapter, index) => (
              <li key={chapter.id} className="memoir-toc-row" data-chapter-id={chapter.id}>
                <span className="memoir-toc-number">{index + 1}</span>
                <div className="memoir-toc-copy">
                  <Link className="memoir-toc-title" to={`/studios/memoir/${chapter.id}`}>
                    {chapter.title || chapter.prompt}
                  </Link>
                  <div className="memoir-toc-meta">
                    {chapter.has_audio ? (
                      <span>Real recording · {formatDuration(chapter.duration_seconds)}</span>
                    ) : (
                      <span>Typed chapter · no recording</span>
                    )}
                    <span>{chapter.photos.length > 0 ? `${chapter.photos.length} photo${chapter.photos.length === 1 ? '' : 's'}` : 'No photos'}</span>
                    <span>{TRANSCRIPT_LABEL[chapter.transcript_status] ?? 'Transcript: none'}</span>
                    <span>{formatChapterDate(chapter.created_at)}</span>
                  </div>
                </div>
                <div className="memoir-toc-actions">
                  <button
                    type="button"
                    className="ghost-button"
                    aria-label={`Move ${chapter.title} up`}
                    disabled={index === 0 || busyId !== null}
                    onClick={() => void moveChapter(index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="ghost-button"
                    aria-label={`Move ${chapter.title} down`}
                    disabled={index === ordered.length - 1 || busyId !== null}
                    onClick={() => void moveChapter(index, 1)}
                  >
                    ↓
                  </button>
                  <Link className="text-button" to={`/studios/memoir/${chapter.id}`}>
                    Open
                  </Link>
                  <button
                    type="button"
                    className="text-button danger-text"
                    disabled={busyId === chapter.id}
                    onClick={() => void removeChapter(chapter)}
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="memoir-export" aria-label="Export">
        <div>
          <p className="eyebrow">Export</p>
          <h2>Take your book with you</h2>
          <p className="field-hint">
            The audiobook pack includes your real recordings, photos, a printable PDF and a playlist.
            Exports run in the background and keep your studio responsive.
          </p>
        </div>
        <div className="memoir-export-actions">
          {EXPORT_OPTIONS.map((option) => (
            <button
              key={option.format}
              type="button"
              className="ui-button ui-button-secondary"
              disabled={exporting || ordered.length === 0}
              onClick={() => void startExport(option.format)}
            >
              {exporting && exportJob?.format === option.format ? 'Preparing…' : option.label}
            </button>
          ))}
        </div>
        {exportJob && (
          <p className="memoir-export-status" role="status">
            {exportJob.status === 'queued' && 'Queued — preparing your export…'}
            {exportJob.status === 'ready' && 'Ready'}
            {exportJob.status === 'failed' && 'Export failed'}
          </p>
        )}
        {exportMessage && (
          <p className="settings-saved" role="status">
            {exportMessage}
          </p>
        )}
        {exportError && (
          <p className="form-error" role="alert">
            {exportError}
          </p>
        )}
      </section>

      <section className="memoir-legacy-link" aria-label="Legacy settings">
        <div>
          <p className="eyebrow">Legacy settings</p>
          <h2>Posthumous playback stays off by default</h2>
          <p className="field-hint">
            Decide only if you want to: record an executor, a next-of-kin contact and a written
            instruction, with real recordings as the family default.
          </p>
        </div>
        <Link className="ui-button ui-button-secondary" to="/studios/memoir/legacy">
          Open Legacy settings
        </Link>
      </section>
    </div>
  );
}
