import { useState } from 'react';
import { api } from '../../../api';
import { downloadBlob } from '../../../download';

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export interface PresenterExportState {
  busy: string | null;
  error: string | null;
  downloadScriptSubtitles: (script: string, format: 'srt' | 'vtt', filename: string) => Promise<boolean>;
  downloadJobSubtitles: (jobId: string, format: 'srt' | 'vtt') => Promise<boolean>;
  downloadJobManifest: (jobId: string, filename: string) => Promise<boolean>;
  exportPack: (jobIds: string[], includeVideo?: boolean) => Promise<boolean>;
}

/** Downloads used by Present studio and ClipResult: subtitles, provenance manifest, clip pack. */
export function usePresenterExport(): PresenterExportState {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(key: string, action: () => Promise<void>): Promise<boolean> {
    if (busy) return false;
    setBusy(key);
    setError(null);
    try {
      await action();
      return true;
    } catch (caught) {
      setError(message(caught));
      return false;
    } finally {
      setBusy(null);
    }
  }

  return {
    busy,
    error,
    downloadScriptSubtitles: (script, format, filename) =>
      run('script-subtitles', async () => {
        if (!script.trim()) return;
        const body = await api.presenterSubtitles(script.trim(), format);
        downloadBlob(
          new Blob([body], {
            type:
              format === 'srt'
                ? 'application/x-subrip;charset=utf-8'
                : 'text/vtt;charset=utf-8',
          }),
          filename,
        );
      }),
    downloadJobSubtitles: (jobId, format) =>
      run(`job-${jobId}-${format}`, async () => {
        const { blob, filename } = await api.presenterJobSubtitles(jobId, format);
        downloadBlob(blob, filename);
      }),
    downloadJobManifest: (jobId, filename) =>
      run(`manifest-${jobId}`, async () => {
        const manifest = await api.presenterJobProvenance(jobId);
        downloadBlob(
          new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' }),
          filename,
        );
      }),
    exportPack: (jobIds, includeVideo = true) =>
      run('pack', async () => {
        if (jobIds.length === 0) return;
        const { blob, filename } = await api.exportPresenterPack(jobIds, includeVideo);
        downloadBlob(blob, filename);
      }),
  };
}
