import { useEffect, useState } from 'react';
import { api } from '../api';
import { downloadBlob } from '../download';
import { formatTime } from '../format';
import type { ForgetReceipt, Persona, PersonaDataSummary } from '../types';

interface PrivacyModalProps {
  persona: Persona;
  onClose: () => void;
  onChanged: (scopes: string[]) => void | Promise<void>;
}

type ScopeId = 'memories' | 'knowledge' | 'conversations' | 'renders' | 'voice' | 'shares';

const SCOPE_COPY: Record<ScopeId, { label: string; consequence: string }> = {
  memories: {
    label: 'Memories',
    consequence:
      'Forgets every saved memory note and pending memory proposal for this persona. Chats and files stay.',
  },
  knowledge: {
    label: 'Knowledge documents',
    consequence:
      'Deletes every uploaded knowledge document, its chunks and its search index entries for this persona. Memories and chats stay.',
  },
  conversations: {
    label: 'Conversations',
    consequence:
      'Deletes this persona’s chats (including coach sessions and visitor-channel chats), summaries, scorecards and pending approvals. Share links for those chats stop working.',
  },
  renders: {
    label: 'Rendered clips',
    consequence: 'Deletes presenter videos, their files on disk and clip share links.',
  },
  voice: {
    label: 'Voice clone',
    consequence:
      'Revokes consent, deletes the voice sample and any clips rendered with this persona’s voice. The photo stays.',
  },
  shares: {
    label: 'Share links',
    consequence: 'Deletes read-only share links for this persona’s chats and clips.',
  },
};

const SCOPE_ORDER: ScopeId[] = [
  'conversations',
  'memories',
  'knowledge',
  'voice',
  'renders',
  'shares',
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function PrivacyModal({ persona, onClose, onChanged }: PrivacyModalProps) {
  const [summary, setSummary] = useState<PersonaDataSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyScope, setBusyScope] = useState<ScopeId | null>(null);
  const [confirmScope, setConfirmScope] = useState<ScopeId | null>(null);
  const [receipts, setReceipts] = useState<ForgetReceipt[]>([]);
  const [exportBusy, setExportBusy] = useState<'archive' | 'report' | null>(null);

  async function refresh() {
    try {
      setSummary(await api.personaDataSummary(persona.id));
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose, persona.id]);

  async function forget(scope: ScopeId) {
    if (busyScope) return;
    if (confirmScope !== scope) {
      setConfirmScope(scope);
      return;
    }
    setBusyScope(scope);
    setError(null);
    try {
      const receipt = await api.forgetPersonaData(persona.id, [scope]);
      setReceipts((previous) => [receipt, ...previous].slice(0, 4));
      setConfirmScope(null);
      await refresh();
      await onChanged([scope]);
    } catch (forgetError) {
      setError(errorMessage(forgetError));
    } finally {
      setBusyScope(null);
    }
  }

  function scopeDetail(scope: ScopeId, data: PersonaDataSummary): string {
    switch (scope) {
      case 'memories': {
        const pending = data.counts.memory_candidates ?? 0;
        return `${data.scopes.memories} memory note${data.scopes.memories === 1 ? '' : 's'}${
          pending > 0 ? ` · ${pending} proposed` : ''
        }`;
      }
      case 'knowledge':
        return `${data.scopes.knowledge ?? 0} document${
          (data.scopes.knowledge ?? 0) === 1 ? '' : 's'
        } · local full-text index`;
      case 'conversations':
        return `${data.scopes.conversations} conversation${data.scopes.conversations === 1 ? '' : 's'} · ${data.counts.messages} messages`;
      case 'renders':
        return `${data.scopes.renders} clip${data.scopes.renders === 1 ? '' : 's'} · ${formatBytes(data.bytes.renders)}`;
      case 'voice':
        return data.voice.custom
          ? `custom voice sample · ${formatBytes(data.bytes.voice_sample)} · consent recorded`
          : 'no custom voice on file';
      case 'shares':
        return `${data.scopes.shares} active link${data.scopes.shares === 1 ? '' : 's'}`;
    }
  }

  function downloadReceipt(receipt: ForgetReceipt) {
    downloadBlob(
      new Blob([JSON.stringify(receipt, null, 2)], { type: 'application/json' }),
      `forget-receipt-${receipt.receipt_id.slice(0, 8)}.json`,
    );
  }

  async function downloadArchive() {
    if (exportBusy) return;
    setExportBusy('archive');
    setError(null);
    try {
      const { blob, filename } = await api.exportDataArchive();
      downloadBlob(blob, filename);
    } catch (exportError) {
      setError(errorMessage(exportError));
    } finally {
      setExportBusy(null);
    }
  }

  async function downloadDeletionReport() {
    if (exportBusy) return;
    setExportBusy('report');
    setError(null);
    try {
      const { blob, filename } = await api.deletionReport();
      downloadBlob(blob, filename);
    } catch (exportError) {
      setError(errorMessage(exportError));
    } finally {
      setExportBusy(null);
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
      <div className="modal privacy-modal" role="dialog" aria-modal="true" aria-labelledby="privacy-title">
        <div className="modal-head">
          <div>
            <p className="eyebrow">Your data · {persona.name}</p>
            <h2 id="privacy-title">Privacy &amp; data controls</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <p className="field-hint">
          Choose exactly what to forget. Each action deletes the data and a receipt is recorded in
          your local hash-chained audit log. Photo and persona settings are only removed by deleting
          the whole persona in <strong>Edit persona</strong>.
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {loading && !summary ? (
          <p className="field-hint">Loading data summary…</p>
        ) : summary ? (
          <>
            <div className="privacy-stats" aria-label="Stored data summary">
              <span>{formatBytes(summary.bytes.photo)} photo</span>
              <span>{formatBytes(summary.bytes.voice_sample)} voice</span>
              <span>{formatBytes(summary.bytes.renders)} clips</span>
              <span>{summary.counts.channels} visitor channel{summary.counts.channels === 1 ? '' : 's'}</span>
            </div>
            <ul className="scope-list">
              {SCOPE_ORDER.map((scope) => {
                const copy = SCOPE_COPY[scope];
                const confirming = confirmScope === scope;
                return (
                  <li key={scope} className="scope-card">
                    <div className="scope-copy">
                      <span className="scope-title">{copy.label}</span>
                      <span className="note-meta">{scopeDetail(scope, summary)}</span>
                      <span className="scope-consequence">{copy.consequence}</span>
                    </div>
                    <div className="scope-actions">
                      <button
                        type="button"
                        className={`text-button danger-text ${confirming ? 'is-confirming' : ''}`}
                        onClick={() => void forget(scope)}
                        disabled={busyScope !== null}
                      >
                        {busyScope === scope
                          ? 'Forgetting…'
                          : confirming
                            ? `Confirm: forget ${copy.label.toLowerCase()}`
                            : `Forget ${copy.label.toLowerCase()}`}
                      </button>
                      {confirming && busyScope === null && (
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => setConfirmScope(null)}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        ) : null}
        <section
          className="receipt-panel data-archive-panel"
          aria-label="Data archive and deletion report"
        >
          <span className="field-label">Data archive &amp; deletion report</span>
          <p className="field-hint">
            Download a ZIP copy of everything stored on this machine (personas, chats, memories,
            notes, tasks, knowledge documents, consents, settings, audit log and media) or a JSON
            deletion report verified against the audit hash chain. API keys, tokens, password
            hashes and signing keys are never included.
          </p>
          <div className="data-archive-actions">
            <button
              type="button"
              className="ghost-button"
              onClick={() => void downloadDeletionReport()}
              disabled={exportBusy !== null}
            >
              {exportBusy === 'report' ? 'Preparing report…' : 'Deletion report (.json)'}
            </button>
            <button
              type="button"
              className="ghost-button"
              onClick={() => void downloadArchive()}
              disabled={exportBusy !== null}
            >
              {exportBusy === 'archive' ? 'Preparing archive…' : 'Download data archive (.zip)'}
            </button>
          </div>
        </section>
        {receipts.length > 0 && (
          <section className="receipt-panel" aria-label="Deletion receipts">
            <span className="field-label">Deletion receipts</span>
            {receipts.map((receipt) => (
              <div key={receipt.receipt_id} className="receipt-item">
                <div className="receipt-copy">
                  <strong>
                    {receipt.scopes.join(', ')} · {formatTime(receipt.created_at)}
                  </strong>
                  <span className="note-meta">
                    Deleted{' '}
                    {Object.entries(receipt.deleted)
                      .map(([key, value]) => `${value} ${key.replace(/_/g, ' ')}`)
                      .join(' · ') || 'nothing'}
                  </span>
                  <code className="provenance-hash">receipt {receipt.receipt_id.slice(0, 8)}</code>
                </div>
                <button
                  type="button"
                  className="ghost-button small-button"
                  onClick={() => downloadReceipt(receipt)}
                >
                  Download
                </button>
              </div>
            ))}
          </section>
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
