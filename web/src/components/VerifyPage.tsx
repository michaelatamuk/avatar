import { useState, type ChangeEvent, type FormEvent } from 'react';
import { api } from '../api';
import { downloadBlob } from '../download';
import { formatTime } from '../format';
import type { VerifyMediaResult } from '../api/trust';
import type { VerifyResult } from '../types';
import { Icon } from '../ui/Icon';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function shortHash(value: string | null | undefined): string {
  return value ? `${value.slice(0, 20)}…` : '—';
}

export function VerifyPage() {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaResult, setMediaResult] = useState<VerifyMediaResult | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  function chooseMediaFile(event: ChangeEvent<HTMLInputElement>) {
    setMediaFile(event.target.files?.[0] ?? null);
    setMediaResult(null);
    setMediaError(null);
  }

  async function checkMedia(event?: FormEvent) {
    event?.preventDefault();
    if (!mediaFile || mediaBusy) return;
    setMediaBusy(true);
    setMediaError(null);
    setMediaResult(null);
    try {
      setMediaResult(await api.verifyMedia(mediaFile));
    } catch (checkError) {
      setMediaError(errorMessage(checkError));
    } finally {
      setMediaBusy(false);
    }
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.files?.[0] ?? null;
    setFile(next);
    setResult(null);
    setError(null);
  }

  async function verify(event?: FormEvent) {
    event?.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api.verifyArtifact(file));
    } catch (verifyError) {
      setError(errorMessage(verifyError));
    } finally {
      setBusy(false);
    }
  }

  function downloadManifest() {
    const manifest = result?.manifest;
    if (!manifest) return;
    downloadBlob(
      new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' }),
      'avatar-provenance-manifest.json',
    );
  }

  const manifest = result?.manifest ?? null;

  return (
    <div className="share-page verify-page">
      <header className="share-page-header">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <span />
          </div>
          <div>
            <div className="brand-name">AVATAR</div>
            <div className="brand-tag">provenance verifier</div>
          </div>
        </div>
        <a className="text-button verify-home-link" href="/">
          Open studio
        </a>
      </header>
      <main className="share-page-main">
        <section className="share-card verify-card" aria-labelledby="verify-title">
          <div className="share-card-head">
            <div>
              <p className="eyebrow">Trust &amp; provenance</p>
              <h1 id="verify-title">Check an Avatar export</h1>
              <p className="stage-subtitle">
                Upload an MP4, PNG or WAV exported by Avatar. Nothing is stored.
              </p>
            </div>
            <span className="share-ai-label">AI-generated content</span>
          </div>
          <p className="field-hint">
            Avatar marks exports in layers: a visible <strong>AI-generated content</strong> label,
            a spread-spectrum audio watermark, a signed provenance manifest embedded in MP4
            files, and a <strong>GB 45438-2025 AIGC</strong> metadata label in MP4, PNG and WAV
            files. Verification checks the manifest signature and media hash (MP4), the
            registered watermark token (WAV) or the embedded AIGC metadata and hash (PNG/WAV).
          </p>
          <form className="verify-form" onSubmit={(event) => void verify(event)}>
            <label className="field">
              <span className="field-label">Export file</span>
              <input
                type="file"
                accept=".mp4,.png,.wav,video/mp4,image/png,audio/wav,audio/x-wav,audio/wave"
                onChange={chooseFile}
                disabled={busy}
              />
            </label>
            <button
              type="submit"
              className="primary-button"
              disabled={!file || busy}
            >
              {busy ? 'Verifying…' : 'Verify file'}
            </button>
          </form>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {result && (
            <div
              className={`verify-result ${result.verified ? 'is-verified' : 'is-unverified'}`}
              role="status"
              aria-live="polite"
            >
              <div className="verify-result-head">
                <span className="verify-badge">
                  {result.verified ? (
                    <>
                      <Icon name="check" size={14} /> Verified
                    </>
                  ) : (
                    <>
                      <Icon name="close" size={14} /> Not verified
                    </>
                  )}
                </span>
                <span className="note-meta">
                  {result.kind === 'video'
                    ? 'MP4 manifest + AIGC metadata'
                    : result.kind === 'audio'
                      ? 'WAV watermark + AIGC metadata'
                      : result.kind === 'image'
                        ? 'PNG AIGC metadata'
                        : 'Unsupported file'}
                </span>
              </div>
              {result.verified ? (
                <>
                  <p className="verify-label">{result.label ?? 'AI-generated content'}</p>
                  <dl className="verify-facts">
                    {result.content_type && (
                      <>
                        <dt>Content type</dt>
                        <dd>{result.content_type}</dd>
                      </>
                    )}
                    {result.content_id && (
                      <>
                        <dt>Content ID</dt>
                        <dd>
                          <code>{result.content_id}</code>
                        </dd>
                      </>
                    )}
                    {result.aigc && (
                      <>
                        <dt>AIGC metadata</dt>
                        <dd>
                          Label {result.aigc.Label} · {result.aigc.ContentProducer} ·{' '}
                          <code>{result.aigc.ProduceID}</code>
                          {result.aigc.ReservedCode1 ? ' · integrity code recorded' : ''}
                        </dd>
                      </>
                    )}
                    {result.kind === 'audio' && result.watermark_token && (
                      <>
                        <dt>Watermark</dt>
                        <dd>
                          <code>{result.watermark_token}</code> · {result.scheme}
                        </dd>
                      </>
                    )}
                    {result.kind === 'audio' && result.created_at && (
                      <>
                        <dt>Registered</dt>
                        <dd>{formatTime(result.created_at)}</dd>
                      </>
                    )}
                    {result.kind === 'video' && (
                      <>
                        <dt>Signature</dt>
                        <dd>{result.signature_valid ? 'Valid (HMAC-SHA256)' : 'Invalid'}</dd>
                        <dt>Media hash</dt>
                        <dd>{result.hash_valid ? 'Matches manifest' : 'Mismatch'}</dd>
                      </>
                    )}
                  </dl>
                  {manifest && (
                    <details className="verify-manifest" open>
                      <summary>Provenance manifest</summary>
                      <dl className="verify-facts">
                        <dt>Manifest</dt>
                        <dd>
                          {manifest.format ?? 'avatar-provenance-manifest-v1'} · v
                          {manifest.version ?? 1}
                        </dd>
                        <dt>App</dt>
                        <dd>
                          {manifest.app.name} v{manifest.app.version}
                        </dd>
                        <dt>Generated</dt>
                        <dd>{formatTime(manifest.generated_at)}</dd>
                        <dt>Persona</dt>
                        <dd>
                          {manifest.persona.name} ({manifest.persona.mode})
                        </dd>
                        <dt>Visible mark</dt>
                        <dd>
                          {manifest.layers?.visible_mark?.label ?? manifest.label}
                          {manifest.layers?.visible_mark?.burned_in
                            ? ' · burned into video frames'
                            : ''}
                        </dd>
                        {manifest.layers?.audio_watermark?.token && (
                          <>
                            <dt>Audio watermark</dt>
                            <dd>
                              <code>{manifest.layers.audio_watermark.token}</code> ·{' '}
                              {manifest.layers.audio_watermark.scheme}
                            </dd>
                          </>
                        )}
                        {manifest.consent_id && (
                          <>
                            <dt>Consent ID</dt>
                            <dd>
                              <code>{manifest.consent_id}</code>
                            </dd>
                          </>
                        )}
                        {manifest.content?.aspect && (
                          <>
                            <dt>Framing</dt>
                            <dd>{manifest.content.aspect}</dd>
                          </>
                        )}
                        {manifest.content?.captions && manifest.content.captions !== 'none' && (
                          <>
                            <dt>Captions</dt>
                            <dd>{manifest.content.captions}</dd>
                          </>
                        )}
                        {manifest.render?.job_id && (
                          <>
                            <dt>Render</dt>
                            <dd>
                              {manifest.render.title} · {manifest.render.job_id}
                            </dd>
                          </>
                        )}
                        {manifest.content?.sha256 && (
                          <>
                            <dt>Media SHA-256</dt>
                            <dd title={manifest.content.sha256}>
                              <code>{shortHash(manifest.content.sha256)}</code>
                            </dd>
                          </>
                        )}
                        <dt>Audit chain</dt>
                        <dd>
                          {manifest.audit.verified ? 'Verified' : 'Could not be verified'}
                          {manifest.audit.tail_hash
                            ? ` · tip ${shortHash(manifest.audit.tail_hash)}`
                            : ''}
                        </dd>
                      </dl>
                      <div className="verify-manifest-actions">
                        <button type="button" className="ghost-button" onClick={downloadManifest}>
                          Download manifest (.json)
                        </button>
                      </div>
                    </details>
                  )}
                </>
              ) : (
                <ul className="verify-reasons">
                  {(result.reasons ?? ['This file could not be verified.']).map((reason, index) => (
                    <li key={index}>{reason}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <p className="field-hint verify-footnote">
            Verification is performed locally by this self-hosted Avatar instance. A valid
            signature means the manifest was issued here and the media hash matches; the audio
            watermark checks a token registered in this instance&apos;s database.
          </p>
        </section>
        <section className="share-card verify-card verify-media-card" aria-labelledby="verify-media-title">
          <div>
            <p className="eyebrow">Local media check</p>
            <h2 id="verify-media-title">Check a media file locally</h2>
            <p className="field-hint">
              Inspect an image, audio or video file on this machine: SHA-256 hash, format,
              embedded metadata and any AI-generation markers. Nothing is sent to a cloud service.
            </p>
          </div>
          <form className="verify-form" onSubmit={(event) => void checkMedia(event)}>
            <label className="field">
              <span className="field-label">Media file</span>
              <input
                type="file"
                accept="image/*,audio/*,video/*,.png,.jpg,.jpeg,.webp,.wav,.mp3,.ogg,.mp4"
                onChange={chooseMediaFile}
                disabled={mediaBusy}
              />
            </label>
            <button type="submit" className="primary-button" disabled={!mediaFile || mediaBusy}>
              {mediaBusy ? 'Checking…' : 'Check file'}
            </button>
          </form>
          {mediaError && (
            <p className="form-error" role="alert">
              {mediaError}
            </p>
          )}
          {mediaResult && (
            <div className="verify-result" role="status" aria-live="polite">
              <div className="verify-result-head">
                <span className="verify-badge">{mediaResult.label}</span>
                <span className="note-meta">
                  {mediaResult.filename} · {mediaResult.size_bytes.toLocaleString()} bytes
                </span>
              </div>
              <dl className="verify-facts">
                <dt>SHA-256</dt>
                <dd>
                  <code>{mediaResult.sha256}</code>
                </dd>
              </dl>
              <ul className="verify-checks">
                {mediaResult.checks.map((check) => (
                  <li key={check.id} className={`verify-check is-${check.status}`}>
                    <span className="verify-check-status">{check.status}</span>
                    <div>
                      <strong>{check.label}</strong>
                      <p>{check.detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="field-hint verify-media-note">{mediaResult.note}</p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
