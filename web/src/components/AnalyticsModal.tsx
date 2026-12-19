import { useEffect, useState } from 'react';
import { api } from '../api';
import { downloadBlob } from '../download';
import type { AnalyticsSummary } from '../types';

interface AnalyticsModalProps {
  onClose: () => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function formatCallDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0 s';
  if (seconds < 60) return `${Math.round(seconds)} s`;
  return `${(seconds / 60).toFixed(1)} min`;
}

export function AnalyticsModal({ onClose }: AnalyticsModalProps) {
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(period = days) {
    setLoading(true);
    try {
      setSummary(await api.analyticsSummary(period));
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load(days);
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, onClose]);

  async function toggleEnabled(enabled: boolean) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.setAnalyticsEnabled(enabled);
      await load();
    } catch (toggleError) {
      setError(errorMessage(toggleError));
    } finally {
      setBusy(false);
    }
  }

  async function clearEvents() {
    if (busy) return;
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.clearAnalytics();
      setConfirmClear(false);
      await load();
    } catch (clearError) {
      setError(errorMessage(clearError));
    } finally {
      setBusy(false);
    }
  }

  async function exportCsv() {
    setError(null);
    try {
      const { blob, filename } = await api.analyticsCsv(days);
      downloadBlob(blob, filename);
    } catch (exportError) {
      setError(errorMessage(exportError));
    }
  }

  const enabled = summary?.enabled ?? false;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal analytics-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="analytics-title"
      >
        <div className="modal-head">
          <div>
            <p className="eyebrow">Local insights · zero telemetry</p>
            <h2 id="analytics-title">Local analytics</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <p className="field-hint">
          Off by default and stored only in this machine&apos;s SQLite database — nothing is sent
          anywhere. When enabled, Avatar counts share-page views, embed opens and visitor
          messages (with the question text for the top-questions list), and live-call duration.
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <label className="checkbox-inline analytics-toggle">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => void toggleEnabled(event.target.checked)}
            disabled={busy || loading || !summary}
          />
          <span>Record local analytics on this machine (opt-in)</span>
        </label>
        <div className="analytics-toolbar">
          <label className="field analytics-period">
            <span className="field-label">Period</span>
            <select
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
              disabled={loading || busy}
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
          </label>
          <span className="note-meta">
            {loading
              ? 'Loading…'
              : `${summary?.total_events ?? 0} event${summary?.total_events === 1 ? '' : 's'} recorded`}
          </span>
        </div>
        {summary && (
          <>
            <div className="analytics-stats">
              <div className="analytics-stat">
                <span className="analytics-stat-value">{summary.share_views}</span>
                <span className="analytics-stat-label">Share views</span>
              </div>
              <div className="analytics-stat">
                <span className="analytics-stat-value">{summary.embed_opens}</span>
                <span className="analytics-stat-label">Embed opens</span>
              </div>
              <div className="analytics-stat">
                <span className="analytics-stat-value">{summary.embed_messages}</span>
                <span className="analytics-stat-label">Visitor messages</span>
              </div>
              <div className="analytics-stat">
                <span className="analytics-stat-value">{summary.live_calls}</span>
                <span className="analytics-stat-label">Live calls</span>
              </div>
              <div className="analytics-stat">
                <span className="analytics-stat-value">
                  {formatCallDuration(summary.call_seconds)}
                </span>
                <span className="analytics-stat-label">Call time</span>
              </div>
            </div>

            <section className="analytics-section" aria-label="Top questions">
              <span className="field-label">Top visitor questions</span>
              {summary.top_questions.length === 0 ? (
                <p className="field-hint">No visitor questions recorded in this period.</p>
              ) : (
                <ol className="analytics-questions">
                  {summary.top_questions.map((item) => (
                    <li key={item.question}>
                      <span>{item.question}</span>
                      <span className="analytics-count">×{item.count}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            {summary.by_persona.length > 0 && (
              <section className="analytics-section" aria-label="By persona">
                <span className="field-label">By persona</span>
                <ul className="analytics-personas">
                  {summary.by_persona.map((row) => (
                    <li key={row.persona_id}>
                      <strong>{row.persona_name}</strong>
                      <span className="note-meta">
                        {row.share_views} share views · {row.embed_messages} visitor messages ·{' '}
                        {row.live_calls} calls · {formatCallDuration(row.call_seconds)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
        <div className="modal-actions">
          <button
            type="button"
            className={`text-button danger-text ${confirmClear ? 'is-confirming' : ''}`}
            onClick={() => void clearEvents()}
            disabled={busy || loading || !summary || summary.total_events === 0}
          >
            {confirmClear ? 'Confirm: delete all local events' : 'Clear local events'}
          </button>
          {confirmClear && !busy && (
            <button type="button" className="text-button" onClick={() => setConfirmClear(false)}>
              Cancel
            </button>
          )}
          <span className="actions-spacer" />
          <button
            type="button"
            className="ghost-button"
            onClick={() => void exportCsv()}
            disabled={loading || busy}
          >
            Export CSV
          </button>
          <button type="button" className="primary-button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
