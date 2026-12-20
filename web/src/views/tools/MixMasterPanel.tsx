import { useEffect, useState } from 'react';
import {
  createMixMasterClip,
  mixMasterPresets,
  type MixMasterPreset,
  type MixMasterRecord,
} from '../../api/mixMaster';

const FALLBACK_PRESETS: MixMasterPreset[] = [
  {
    id: 'clean',
    title: 'Clean and level',
    description: 'Gentle high-pass, light compression and limiter.',
    target: 'Tidy clean-up + safety limiter',
  },
  {
    id: 'loudness',
    title: 'Loudness -14 LUFS',
    description: 'Streaming loudness normalisation to -14 LUFS.',
    target: '-14 LUFS',
  },
  {
    id: 'podcast',
    title: 'Podcast -16 LUFS',
    description: 'Spoken-word loudness normalisation to -16 LUFS.',
    target: '-16 LUFS',
  },
  {
    id: 'broadcast',
    title: 'Broadcast -23 LUFS',
    description: 'Stricter broadcast loudness normalisation to -23 LUFS.',
    target: '-23 LUFS',
  },
  {
    id: 'peak',
    title: 'Peak normalize (-1 dBFS)',
    description: 'Measures the loudest peak and scales the clip to -1 dBFS.',
    target: '-1 dBFS peak',
  },
];

const FALLBACK_NOTE =
  'Runs locally with ffmpeg loudness/peak presets; the backend returns an honest error if ffmpeg is unavailable or the audio cannot be read. No cloud service is called.';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function MixMasterPanel({
  compact = false,
  loadPresets = true,
}: {
  compact?: boolean;
  loadPresets?: boolean;
}) {
  const [presets, setPresets] = useState<MixMasterPreset[]>(FALLBACK_PRESETS);
  const [preset, setPreset] = useState('podcast');
  const [audio, setAudio] = useState<File | null>(null);
  const [result, setResult] = useState<MixMasterRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ffmpegAvailable, setFfmpegAvailable] = useState<boolean | null>(null);
  const [note, setNote] = useState(FALLBACK_NOTE);

  useEffect(() => {
    if (!loadPresets) return;
    let cancelled = false;
    mixMasterPresets()
      .then((data) => {
        if (cancelled) return;
        if (data.presets?.length) {
          setPresets(data.presets);
          setPreset((current) =>
            data.presets.some((item) => item.id === current)
              ? current
              : (data.presets[0]?.id ?? current),
          );
        }
        setFfmpegAvailable(data.ffmpeg_available);
        if (data.note) setNote(data.note);
      })
      .catch(() => {
        // Keep the static preset list; uploads still surface the backend's honest error.
      });
    return () => {
      cancelled = true;
    };
  }, [loadPresets]);

  const selectedPreset = presets.find((item) => item.id === preset) ?? null;
  const unavailable = ffmpegAvailable === false;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!audio || busy || unavailable) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await createMixMasterClip({ audio, preset }));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  const measuredPeak = result?.measured?.output?.max_volume_db;

  return (
    <section
      className={`creator-card mix-master-panel${compact ? ' is-compact' : ''}`}
      aria-label="Mix and master"
    >
      <p className="eyebrow">Wave 3 - Mix / Master</p>
      <h2>Master audio locally</h2>
      <p className="field-hint">{note}</p>
      {unavailable && (
        <p className="field-hint" role="status">
          <span className="imagine-badge">Needs local ffmpeg</span> Install ffmpeg or set
          AVATAR_FFMPEG_PATH, then reload to normalise audio. No fake master is produced.
        </p>
      )}
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Audio file to master</span>
          <input
            aria-label="Audio file to master"
            type="file"
            accept="audio/*,.wav,.mp3,.m4a,.aac,.ogg,.opus,.flac,.webm"
            disabled={busy}
            onChange={(event) => {
              setAudio(event.target.files?.[0] ?? null);
              setError(null);
            }}
          />
          {audio && <span className="field-hint">{audio.name}</span>}
        </label>
        <label className="field">
          <span className="field-label">Mastering preset</span>
          <select
            aria-label="Mastering preset"
            value={preset}
            onChange={(event) => setPreset(event.target.value)}
          >
            {presets.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
          {selectedPreset && (
            <span className="field-hint">
              {selectedPreset.description} Target: {selectedPreset.target}.
            </span>
          )}
        </label>
        <div className="creator-actions">
          <button
            type="submit"
            className="primary-button"
            disabled={busy || !audio || unavailable}
          >
            {busy ? 'Normalising locally...' : 'Normalize audio'}
          </button>
        </div>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {result && (
        <div className="scan-result" aria-label="Mix master result">
          <div className="creator-result-head">
            <div>
              <strong>{result.filename}</strong>
              <p className="field-hint">
                {result.preset_title} - {(result.bytes / 1024).toFixed(1)} KB - WAV
              </p>
            </div>
            <span className="imagine-badge">{result.label}</span>
          </div>
          <audio controls src={result.audio_url} aria-label="Mastered audio" />
          {typeof measuredPeak === 'number' && (
            <p className="field-hint">Measured output peak: {measuredPeak} dB</p>
          )}
          <p className="creator-note">{result.note}</p>
          <div className="creator-actions">
            <a
              className="secondary-button"
              href={result.download_url}
              download={`${result.id}.wav`}
            >
              Download mastered WAV
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
