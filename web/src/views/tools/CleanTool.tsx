import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  cleanClips,
  cleanInfo,
  createCleanClip,
  deleteCleanClip,
  downloadCleanClip,
  type CleanClip,
  type CleanInfo,
} from '../../api/clean';
import { triggerBlobDownload } from '../studios/utils';

const AUDIO_TYPES = [
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/ogg',
  'audio/flac',
  'audio/webm',
  'video/webm',
];
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function CleanTool() {
  const [info, setInfo] = useState<CleanInfo | null>(null);
  const [clips, setClips] = useState<CleanClip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState('denoise');
  const [audio, setAudio] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([cleanInfo(), cleanClips()])
      .then(([infoData, clipData]) => {
        if (cancelled) return;
        setInfo(infoData);
        setClips(clipData.clips);
        setSelectedId((current) => current ?? clipData.clips[0]?.id ?? null);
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
    () => clips.find((clip) => clip.id === selectedId) ?? null,
    [clips, selectedId],
  );

  function chooseAudio(file: File | null) {
    setError(null);
    if (!file) {
      setAudio(null);
      return;
    }
    if (file.type && !AUDIO_TYPES.includes(file.type)) {
      setError('Choose a WAV, MP3, M4A, OGG, FLAC or WebM audio file.');
      setAudio(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size > MAX_AUDIO_BYTES) {
      setError('That audio file is larger than 25 MB. Choose a smaller one.');
      setAudio(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setAudio(file);
  }

  function clearAudio() {
    setAudio(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!audio || busy) return;
    setBusy(true);
    setError(null);
    try {
      const clip = await createCleanClip({ audio, mode });
      setClips((previous) => [clip, ...previous]);
      setSelectedId(clip.id);
      clearAudio();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(clipId: string) {
    setError(null);
    try {
      await deleteCleanClip(clipId);
      const remaining = clips.filter((clip) => clip.id !== clipId);
      setClips(remaining);
      if (selectedId === clipId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleDownload() {
    if (!selected) return;
    try {
      triggerBlobDownload(
        await downloadCleanClip(selected),
        `${selected.title}-${selected.mode}.wav`,
      );
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <div className="studio-page tools-page">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Other tools · Clean</p>
          <h1>Clean up your audio locally</h1>
          <p className="studio-lede">
            Reduce background noise or try a basic stereo vocal/instrumental split. Everything
            runs on this machine; no cloud audio service is called.
          </p>
        </div>
        <Link className="text-button" to="/tools">
          All tools
        </Link>
      </div>

      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="field-hint">Opening Clean…</p>}

      <div className="creator-grid">
        <section className="creator-card" aria-label="Clean audio form">
          <p className="eyebrow">Step 1</p>
          <h2>Upload audio</h2>
          <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
            <label className="field">
              <span className="field-label">Audio file</span>
              <input
                id="clean-audio"
                ref={fileInputRef}
                type="file"
                accept="audio/*,video/webm,.wav,.mp3,.m4a,.ogg,.flac"
                onChange={(event) => chooseAudio(event.target.files?.[0] ?? null)}
              />
              {audio && (
                <span className="field-hint">
                  {audio.name}{' '}
                  <button type="button" className="text-button" onClick={clearAudio}>
                    Remove
                  </button>
                </span>
              )}
              <span className="field-hint">
                WAV works offline; MP3, M4A, OGG, FLAC and WebM need local ffmpeg.
              </span>
            </label>

            <fieldset className="field">
              <legend className="field-label">What should Clean do?</legend>
              <div className="preset-grid" role="radiogroup" aria-label="Clean mode">
                {(info?.modes ?? []).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={mode === item.id}
                    className={`preset-card ${mode === item.id ? 'is-active' : ''}`.trim()}
                    onClick={() => setMode(item.id)}
                  >
                    <strong>{item.title}</strong>
                    <span>{item.description}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            {info && <p className="creator-note">{info.note}</p>}

            <div className="creator-actions">
              <button type="submit" className="primary-button" disabled={busy || !audio}>
                {busy ? 'Cleaning locally…' : 'Clean audio'}
              </button>
              <span className="field-hint">
                {info?.worker.worker_clean_available
                  ? 'Local audio worker is connected.'
                  : 'Using the built-in basic local filters.'}
              </span>
            </div>
          </form>
        </section>

        <section className="creator-card" aria-label="Clean result">
          <p className="eyebrow">Step 2</p>
          <h2>Listen and compare</h2>
          {selected ? (
            <div className="clean-result">
              <div className="clean-result-head">
                <div>
                  <strong>{selected.title}</strong>
                  <p className="field-hint">
                    {selected.mode_title} · {selected.duration_seconds}s ·{' '}
                    {selected.sample_rate} Hz · {selected.channels === 2 ? 'stereo' : 'mono'}
                  </p>
                </div>
                <span className="imagine-badge">{selected.label}</span>
              </div>
              <div className="clean-compare">
                <div>
                  <span className="field-label">After · built-in local filter</span>
                  <audio controls src={selected.audio_url} />
                </div>
                <div>
                  <span className="field-label">Original (WAV copy)</span>
                  <audio controls src={selected.original_url} />
                </div>
              </div>
              <p className="creator-note">{selected.note}</p>
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => void handleDownload()}
                >
                  Download WAV
                </button>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => void handleDelete(selected.id)}
                >
                  Remove clip
                </button>
              </div>
            </div>
          ) : (
            <p className="field-hint">
              Clean an audio file and the before/after players will appear here.
            </p>
          )}
        </section>
      </div>

      {clips.length > 0 && (
        <section className="library-strip" aria-label="Clean history">
          <p className="eyebrow">Recent clips</p>
          <ul className="imagine-history">
            {clips.map((clip) => (
              <li key={clip.id}>
                <button
                  type="button"
                  className={`imagine-history-item ${clip.id === selectedId ? 'is-active' : ''}`.trim()}
                  onClick={() => setSelectedId(clip.id)}
                >
                  <span>
                    <strong>{clip.title}</strong>
                    <small>
                      {clip.mode_title} · {clip.duration_seconds}s
                    </small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
