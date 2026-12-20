import { useEffect, useState } from 'react';
import { createGestureClip, gestureInfo, type GestureClip, type GestureInfo } from '../../api/gesture';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function GestureClipPanel() {
  const [info, setInfo] = useState<GestureInfo | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [audio, setAudio] = useState<File | null>(null);
  const [clip, setClip] = useState<GestureClip | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    gestureInfo()
      .then((data) => {
        if (!cancelled) setInfo(data);
      })
      .catch((caught) => {
        if (!cancelled) setError(errorMessage(caught));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const unavailable = Boolean(info && !info.available);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!photo || unavailable || busy) return;
    setBusy(true);
    setError(null);
    try {
      setClip(await createGestureClip({ photo, audio }));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="creator-card gesture-clip-panel" aria-label="Gesture clips">
      <p className="eyebrow">Gesture</p>
      <h2>Gesture clips (worker-gated)</h2>
      <p className="field-hint">
        {info?.note ??
          'Gesture clip generation needs local gesture worker with an installed gesture model. No fake body motion is produced when it is unavailable.'}
      </p>
      {unavailable && (
        <p className="creator-note" role="status">
          <span className="imagine-badge">Needs local gesture worker</span> Disabled until a local
          gesture worker advertises the gesture capability. No fake body motion is produced.
        </p>
      )}
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Person photo</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={unavailable}
            onChange={(event) => {
              setPhoto(event.target.files?.[0] ?? null);
              setError(null);
            }}
          />
          {photo && <span className="field-hint">{photo.name}</span>}
        </label>
        <label className="field">
          <span className="field-label">Speech audio (optional)</span>
          <input
            type="file"
            accept="audio/*,.wav,.mp3,.ogg"
            disabled={unavailable}
            onChange={(event) => setAudio(event.target.files?.[0] ?? null)}
          />
          {audio && <span className="field-hint">{audio.name}</span>}
        </label>
        <div className="creator-actions">
          <button
            type="submit"
            className="primary-button"
            disabled={unavailable || busy || !photo}
          >
            {busy ? 'Generating...' : 'Generate gesture clip'}
          </button>
        </div>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {clip && (
        <div className="clean-result" aria-label="Gesture clip result">
          <video controls src={clip.video_url} aria-label="Gesture clip" />
          <span className="imagine-badge">{clip.label}</span>
          <p className="creator-note">{clip.note}</p>
          <a className="text-button" href={clip.video_url} download>
            Download MP4
          </a>
        </div>
      )}
    </section>
  );
}
