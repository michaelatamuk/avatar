import { useEffect, useState } from 'react';
import { analyzeMirror, mirrorInfo, type MirrorAnalysis, type MirrorInfo } from '../../api/mirror';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function MirrorMotionPanel() {
  const [info, setInfo] = useState<MirrorInfo | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<MirrorAnalysis | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    mirrorInfo()
      .then((data) => {
        if (!cancelled) setInfo(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await analyzeMirror(file));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="creator-card mirror-motion-panel" aria-label="Mirror motion check">
      <p className="eyebrow">Mirror</p>
      <h2>Mirror motion check</h2>
      <p className="field-hint">
        {info?.note ??
          'Samples video frames locally and compares frame differences to estimate motion. Real-time face/hand tracking needs a local MediaPipe/worker.'}
      </p>
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Video or image</span>
          <input
            type="file"
            accept="video/mp4,video/webm,video/quicktime,image/png,image/jpeg,image/webp,.mp4,.webm,.mov,.png,.jpg,.jpeg,.webp"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setError(null);
              setResult(null);
            }}
          />
          {file && <span className="field-hint">{file.name}</span>}
        </label>
        <div className="creator-actions">
          <button type="submit" className="primary-button" disabled={busy || !file}>
            {busy ? 'Analyzing...' : 'Analyze motion'}
          </button>
        </div>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {result && (
        <div className="scan-result" aria-label="Mirror analysis result">
          <div className="creator-result-head">
            <div>
              <strong>{result.filename}</strong>
              <p className="field-hint">
                {result.kind === 'video'
                  ? `${result.frames_sampled} frame(s) sampled · ${result.width}×${result.height}`
                  : `${result.width}×${result.height} image`}
              </p>
            </div>
            <span className="imagine-badge">{result.label}</span>
          </div>
          <p>
            <strong>Motion score: {result.motion_score}/100</strong> · {result.motion_level}
          </p>
          {result.motion_regions.length > 0 && (
            <p className="field-hint">
              Changed region(s):{' '}
              {result.motion_regions
                .slice(0, 4)
                .map((box) => `[${box.join(', ')}]`)
                .join(' ')}
            </p>
          )}
          <p className="creator-note">{result.note}</p>
          {result.tracking && (
            <div className="scan-result" aria-label="Mirror tracking result">
              {result.tracking.available ? (
                <>
                  <strong>{result.tracking.label ?? 'Local MediaPipe face signals'}</strong>
                  {result.tracking.face_detected ? (
                    <p className="field-hint">
                      Face presence {Math.round((result.tracking.face_presence_ratio ?? 0) * 100)}% -
                      eye-contact proxy {Math.round((result.tracking.eye_contact_ratio ?? 0) * 100)}% -
                      smile score {Math.round((result.tracking.smile_score ?? 0) * 100)}%
                    </p>
                  ) : (
                    <p className="field-hint">No face detected in the sampled frames.</p>
                  )}
                  {(result.tracking.hands_enabled || result.tracking.pose_enabled) && (
                    <p className="field-hint">
                      {result.tracking.hands_enabled &&
                        `Hands: ${result.tracking.hands_detected ? `present ${Math.round((result.tracking.hand_presence_ratio ?? 0) * 100)}%` : 'not detected'} - `}
                      {result.tracking.pose_enabled &&
                        `Body pose: ${result.tracking.pose_detected ? `present ${Math.round((result.tracking.pose_presence_ratio ?? 0) * 100)}%` : 'not detected'}`}
                    </p>
                  )}
                  {result.tracking.note && (
                    <p className="creator-note">{result.tracking.note}</p>
                  )}
                </>
              ) : (
                <p className="field-hint">
                  {result.tracking.error ?? 'Face tracking was not available for this media.'}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
