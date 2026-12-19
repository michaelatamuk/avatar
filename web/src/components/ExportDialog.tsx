import { useEffect, useState } from 'react';
import { api } from '../api';
import { downloadBlob } from '../download';

type ExportFormat = 'zip' | 'md' | 'txt' | 'json' | 'srt' | 'vtt';

interface ExportDialogProps {
  conversationId: string;
  conversationTitle: string;
  onClose: () => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

const FORMATS: { value: ExportFormat; label: string; detail: string }[] = [
  {
    value: 'zip',
    label: 'Complete pack (.zip)',
    detail:
      'Markdown, text and JSON transcripts, SRT and WebVTT subtitles, the summary and any ' +
      'recorded audio/video replies, plus a manifest with the AI-generated content label.',
  },
  {
    value: 'md',
    label: 'Markdown (.md)',
    detail: 'Readable transcript with summary, mood and gestures. Review before sharing.',
  },
  {
    value: 'txt',
    label: 'Plain text (.txt)',
    detail: 'Simple timestamped transcript with the summary.',
  },
  {
    value: 'json',
    label: 'JSON (.json)',
    detail: 'Structured export with conversation metadata, emotions and gestures.',
  },
  {
    value: 'srt',
    label: 'Subtitles — SubRip (.srt)',
    detail: 'Timed subtitles for video editors and players.',
  },
  {
    value: 'vtt',
    label: 'Subtitles — WebVTT (.vtt)',
    detail: 'Timed captions with speaker labels for the web.',
  },
];

export function ExportDialog({ conversationId, conversationTitle, onClose }: ExportDialogProps) {
  const [format, setFormat] = useState<ExportFormat>('zip');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function download() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const { blob, filename } = await api.exportConversation(conversationId, format);
      downloadBlob(blob, filename);
      setDone(filename);
    } catch (exportError) {
      setError(errorMessage(exportError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal export-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-title"
      >
        <div className="modal-head">
          <div>
            <p className="eyebrow">Export conversation</p>
            <h2 id="export-title">Download “{conversationTitle}”</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <p className="field-hint">
          Every export carries an <strong>AI-generated content</strong> label and is created on
          this machine. Nothing is uploaded anywhere.
        </p>
        <div className="export-format-list" role="radiogroup" aria-label="Export format">
          {FORMATS.map((option) => (
            <label
              key={option.value}
              className={
                format === option.value
                  ? 'export-format-option selected'
                  : 'export-format-option'
              }
            >
              <input
                type="radio"
                name="export-format"
                value={option.value}
                checked={format === option.value}
                onChange={() => {
                  setFormat(option.value);
                  setDone(null);
                }}
                disabled={busy}
              />
              <span>
                <strong>{option.label}</strong>
                <span className="export-format-detail">{option.detail}</span>
              </span>
            </label>
          ))}
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {done && (
          <p className="wellbeing-saved" role="status">
            Downloaded {done}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={onClose} disabled={busy}>
            Close
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={() => void download()}
            disabled={busy}
          >
            {busy ? 'Preparing…' : 'Download'}
          </button>
        </div>
      </div>
    </div>
  );
}
