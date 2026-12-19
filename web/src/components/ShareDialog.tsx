import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import { absoluteUrl, copyText } from '../download';
import { formatTime } from '../format';
import type { ShareLink } from '../types';

interface ShareDialogProps {
  resourceType: 'conversation' | 'render';
  resourceId: string;
  label?: string;
  onClose: () => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function ShareDialog({ resourceType, resourceId, label, onClose }: ShareDialogProps) {
  const [shares, setShares] = useState<ShareLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [expiresHours, setExpiresHours] = useState('168');
  const [maxViews, setMaxViews] = useState('');
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function refresh() {
    try {
      const items = await api.shares(resourceType, resourceId);
      setShares(items.filter((item) => !item.revoked));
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
  }, [resourceType, resourceId]);

  async function create(event: FormEvent) {
    event.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const created = await api.createShare({
        resource_type: resourceType,
        resource_id: resourceId,
        label: label ?? '',
        password: password.trim() || undefined,
        expires_hours: expiresHours ? Number(expiresHours) : undefined,
        max_views: maxViews ? Number(maxViews) : undefined,
      });
      setShares((previous) => [created, ...previous]);
      setPassword('');
    } catch (createError) {
      setError(errorMessage(createError));
    } finally {
      setCreating(false);
    }
  }

  async function revoke(shareId: string) {
    setError(null);
    try {
      await api.revokeShare(shareId);
      setShares((previous) => previous.filter((item) => item.id !== shareId));
    } catch (revokeError) {
      setError(errorMessage(revokeError));
    }
  }

  async function copy(share: ShareLink) {
    const ok = await copyText(absoluteUrl(share.url));
    setCopiedId(ok ? share.id : null);
    if (ok) window.setTimeout(() => setCopiedId(null), 1600);
  }

  return (
    <div
      className="modal-backdrop share-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal share-dialog" role="dialog" aria-modal="true" aria-labelledby="share-title">
        <div className="modal-head">
          <div>
            <p className="eyebrow">Read-only link</p>
            <h2 id="share-title">Share {resourceType === 'render' ? 'this clip' : 'this conversation'}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <p className="field-hint">
          Anyone with the link sees a read-only page with an <strong>AI-generated content</strong>{' '}
          label. Links can have a password, an expiry and a view limit, and you can revoke them at
          any time.
        </p>
        <form className="share-form" onSubmit={create}>
          <label className="field">
            <span className="field-label">Password (optional)</span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              maxLength={128}
              autoComplete="new-password"
              placeholder="Leave empty for an open link"
            />
          </label>
          <label className="field">
            <span className="field-label">Expires in hours</span>
            <input
              type="number"
              min={1}
              max={8760}
              value={expiresHours}
              onChange={(event) => setExpiresHours(event.target.value)}
              placeholder="Never"
            />
          </label>
          <label className="field">
            <span className="field-label">Max views</span>
            <input
              type="number"
              min={1}
              max={100000}
              value={maxViews}
              onChange={(event) => setMaxViews(event.target.value)}
              placeholder="Unlimited"
            />
          </label>
          <div className="share-create-row">
            <button type="submit" className="primary-button" disabled={creating}>
              {creating ? 'Creating…' : 'Create link'}
            </button>
          </div>
        </form>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {loading ? (
          <p className="field-hint">Loading links…</p>
        ) : shares.length === 0 ? (
          <p className="field-hint">No share links yet.</p>
        ) : (
          <ul className="share-list">
            {shares.map((share) => (
              <li key={share.id} className="share-item">
                <div className="share-item-copy">
                  <code className="share-url">{absoluteUrl(share.url)}</code>
                  <span className="note-meta">
                    {share.protected ? 'Password protected · ' : 'Open link · '}
                    {share.views}
                    {share.max_views ? ` / ${share.max_views}` : ''} views
                    {share.expires_at ? ` · expires ${formatTime(share.expires_at)}` : ''}
                  </span>
                </div>
                <div className="share-item-actions">
                  <button type="button" className="ghost-button" onClick={() => void copy(share)}>
                    {copiedId === share.id ? 'Copied' : 'Copy'}
                  </button>
                  <button type="button" className="text-button danger-text" onClick={() => void revoke(share.id)}>
                    Revoke
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
