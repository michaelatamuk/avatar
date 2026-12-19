import { useEffect, useState } from 'react';
import { api } from '../api';
import { downloadBlob } from '../download';
import { formatTime } from '../format';
import type { Persona, ProvenanceManifest } from '../types';

interface ProvenanceModalProps {
  persona: Persona;
  onClose: () => void;
}

function shortHash(value: string | null | undefined): string {
  return value ? `${value.slice(0, 16)}…` : '—';
}

const MODEL_LABELS: Record<string, string> = {
  speech_recognition: 'Speech recognition',
  speech_synthesis: 'Speech synthesis',
  lip_sync: 'Lip-sync video',
  language_model: 'Language model provider',
};

export function ProvenanceModal({ persona, onClose }: ProvenanceModalProps) {
  const [manifest, setManifest] = useState<ProvenanceManifest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    api
      .personaProvenance(persona.id)
      .then((result) => {
        if (!cancelled) setManifest(result);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : 'Could not load provenance.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKey);
    };
  }, [persona.id, onClose]);

  function downloadManifest() {
    if (!manifest) return;
    const slug =
      persona.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'avatar';
    downloadBlob(
      new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' }),
      `${slug}-provenance.json`,
    );
  }

  const voice = manifest?.voice;
  const consent = voice?.consent;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal provenance-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="provenance-title"
      >
        <div className="modal-head">
          <div>
            <p className="eyebrow">Trust &amp; provenance</p>
            <h2 id="provenance-title">How this was made</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {loading && <p className="field-hint">Gathering provenance details…</p>}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {manifest && (
          <>
            <div className="provenance-banner">
              <span className="share-ai-label">{manifest.label}</span>
              <span className="note-meta">
                {manifest.app.name} v{manifest.app.version} · {formatTime(manifest.generated_at)}
              </span>
            </div>

            <section className="provenance-section">
              <span className="field-label">Voice</span>
              {voice?.type === 'cloned' ? (
                <div className="provenance-card">
                  <p className="provenance-line">
                    <strong>Cloned voice, with explicit consent.</strong> This voice is synthesized
                    locally from your voice sample only for the scopes below.
                  </p>
                  <p className="provenance-meta">
                    Consent granted{' '}
                    {consent?.created_at ? formatTime(consent.created_at) : voice.consent_at ?? '—'}
                    {consent?.expires_at ? ` · expires ${formatTime(consent.expires_at)}` : ''}
                    {consent && !consent.active ? ' · revoked/expired' : ''}
                  </p>
                  <p className="provenance-meta">
                    Scopes: {(consent?.scopes ?? voice.scopes ?? []).join(', ') || '—'}
                  </p>
                  {(consent?.subject_attestation || '') && (
                    <p className="provenance-quote">“{consent?.subject_attestation}”</p>
                  )}
                  <code className="provenance-hash" title={consent?.evidence_hash || voice.evidence_hash || ''}>
                    evidence {shortHash(consent?.evidence_hash ?? voice.evidence_hash)}
                  </code>
                  <code
                    className="provenance-hash"
                    title={consent?.sample_sha256 || voice.sample_sha256 || ''}
                  >
                    sample {shortHash(consent?.sample_sha256 ?? voice.sample_sha256)}
                  </code>
                </div>
              ) : (
                <div className="provenance-card">
                  <p className="provenance-line">
                    <strong>Preset voice</strong> — {voice?.voice_id ?? 'default'} (not a clone).
                  </p>
                  {consent && !consent.active && (
                    <p className="provenance-meta">
                      A previous voice clone was revoked on{' '}
                      {consent.revoked_at ? formatTime(consent.revoked_at) : '—'} and its sample and
                      renders were deleted.
                    </p>
                  )}
                  {voice?.consent_expired && (
                    <p className="provenance-meta">
                      The custom voice consent expired, so the preset voice is used instead.
                    </p>
                  )}
                </div>
              )}
            </section>

            <section className="provenance-section">
              <span className="field-label">Face &amp; media</span>
              <div className="provenance-card">
                <p className="provenance-line">
                  {manifest.photo.present
                    ? 'Portrait supplied for this persona; lip-synced clips are rendered locally.'
                    : 'No photo yet — video replies are off.'}
                </p>
                {manifest.photo.sha256 && (
                  <code className="provenance-hash" title={manifest.photo.sha256}>
                    photo {shortHash(manifest.photo.sha256)}
                  </code>
                )}
                <p className="provenance-meta">
                  {manifest.memory.count} memories · {manifest.renders.ready} ready clips of{' '}
                  {manifest.renders.total} renders · {manifest.shares.active_render_links} active
                  clip share links
                </p>
              </div>
            </section>

            <section className="provenance-section">
              <span className="field-label">Models &amp; processing</span>
              <ul className="provenance-list">
                {Object.entries(manifest.models).map(([key, value]) => (
                  <li key={key}>
                    <span>{MODEL_LABELS[key] ?? key}</span>
                    <span className="provenance-value">{value}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="provenance-section">
              <span className="field-label">Local audit trail</span>
              <div className="provenance-card">
                <p className="provenance-line">
                  {manifest.audit.verified
                    ? 'Hash chain verified — no tampering detected.'
                    : 'Audit chain could not be verified.'}{' '}
                  Approvals and tool actions are recorded in a local append-only log.
                </p>
                <code className="provenance-hash" title={manifest.audit.tail_hash ?? ''}>
                  audit tip {shortHash(manifest.audit.tail_hash)}
                </code>
              </div>
            </section>
          </>
        )}
        <div className="modal-actions">
          <button
            type="button"
            className="ghost-button"
            onClick={downloadManifest}
            disabled={!manifest}
          >
            Download manifest (.json)
          </button>
          <button type="button" className="primary-button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
