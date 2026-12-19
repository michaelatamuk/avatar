import { useEffect, useState } from 'react';
import { api } from '../api';
import { formatTime } from '../format';
import type { AuditEntry, EgressPolicy } from '../types';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

const EVENT_LABELS: Record<string, string> = {
  approval_requested: 'Approval requested',
  approval_resolved: 'Approval decided',
  approval_expired: 'Approval expired',
  approval_arguments_edited: 'Arguments edited',
  tool_executed: 'Tool executed',
  coach_feedback: 'Coach feedback',
};

export function AuditModal({ onClose }: { onClose: () => void }) {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [egress, setEgress] = useState<EgressPolicy | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [auditEntries, egressPolicy] = await Promise.all([
        api.audit(150),
        api.egressPolicy().catch(() => null),
      ]);
      setEntries(auditEntries);
      setEgress(egressPolicy);
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  function details(entry: AuditEntry) {
    const { ts: _ts, event: _event, hash: _hash, prev_hash: _prev, ...rest } = entry;
    return Object.entries(rest)
      .filter(([, value]) => value !== null && value !== undefined && value !== '')
      .map(([key, value]) => `${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)
      .join(' · ');
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal audit-modal" role="dialog" aria-modal="true" aria-labelledby="audit-title">
        <div className="modal-head">
          <div>
            <p className="eyebrow">Trust &amp; safety</p>
            <h2 id="audit-title">Audit log</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <p className="field-hint">
          Append-only, hash-chained record of approvals and tool actions stored locally in{' '}
          <code>~/.avatar/audit.jsonl</code>. Note text is never written here — only a content
          hash and metadata. Newest first.
        </p>
        <div className="audit-toolbar">
          <button type="button" className="ghost-button" onClick={() => void load()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          <span className="note-meta">{entries.length} entries</span>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {egress && (
          <section className="egress-panel" aria-label="Outbound connections">
            <div className="egress-head">
              <span className="field-label">Outbound connections</span>
              <span className="note-meta">
                {egress.enabled
                  ? `Allowlist active: ${egress.allowlist.join(', ')}`
                  : 'Allowlist off — only configured destinations are used'}
                {egress.redact_cloud ? ' · cloud redaction on' : ''}
              </span>
            </div>
            <div className="egress-destinations">
              {egress.destinations.map((item) => (
                <span
                  key={item.component}
                  className={`egress-pill ${item.configured ? 'is-on' : ''}`}
                  title={item.provider}
                >
                  {item.component}: {item.configured ? item.host || item.provider : 'off'}
                </span>
              ))}
            </div>
            {egress.receipts.length > 0 && (
              <ul className="egress-receipts">
                {egress.receipts.slice(0, 4).map((receipt, index) => (
                  <li key={`${receipt.ts}-${index}`}>
                    <time dateTime={receipt.ts}>{formatTime(receipt.ts)}</time>
                    <span>
                      {receipt.component} → {receipt.host} · {receipt.characters} chars
                      {receipt.redacted ? ' · redacted' : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {loading && entries.length === 0 ? (
          <p className="field-hint">Loading audit log…</p>
        ) : entries.length === 0 ? (
          <p className="field-hint">
            Nothing recorded yet. Ask an assistant persona to save a note and approve it.
          </p>
        ) : (
          <ul className="audit-list">
            {entries.map((entry, index) => (
              <li key={`${entry.ts}-${index}`} className="audit-item">
                <div className="audit-item-head">
                  <span className={`audit-event event-${entry.event}`}>
                    {EVENT_LABELS[entry.event] ?? entry.event}
                  </span>
                  <time dateTime={entry.ts}>{formatTime(entry.ts)}</time>
                </div>
                <p className="audit-details">{details(entry)}</p>
                {typeof entry.hash === 'string' && (
                  <span className="note-meta" title={entry.hash}>
                    hash {entry.hash.slice(0, 12)}…
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
