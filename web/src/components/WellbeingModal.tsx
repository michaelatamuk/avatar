import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import type { WellbeingStatus } from '../types';

interface WellbeingModalProps {
  status: WellbeingStatus;
  onClose: () => void;
  onUpdated: (status: WellbeingStatus) => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

const DAILY_OPTIONS = [
  { value: 0, label: 'Off (no limit)' },
  { value: 30, label: '30 minutes' },
  { value: 60, label: '60 minutes' },
  { value: 90, label: '90 minutes' },
  { value: 120, label: '120 minutes' },
];

export function WellbeingModal({ status, onClose, onUpdated }: WellbeingModalProps) {
  const [minorMode, setMinorMode] = useState(status.minor_mode);
  const [dailyMinutes, setDailyMinutes] = useState(status.daily_minutes);
  const [quietStart, setQuietStart] = useState(status.quiet_hours_start);
  const [quietEnd, setQuietEnd] = useState(status.quiet_hours_end);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const start = quietStart.trim();
    const end = quietEnd.trim();
    if ((start && !end) || (!start && end)) {
      setError('Set both quiet-hours times, or leave both empty to turn quiet hours off.');
      return;
    }
    if (start && end && start === end) {
      setError('Quiet-hours start and end must be different.');
      return;
    }
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const updated = await api.updateWellbeing({
        minor_mode: minorMode,
        daily_minutes: dailyMinutes,
        quiet_start: start,
        quiet_end: end,
      });
      onUpdated(updated);
      setSaved(true);
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(false);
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
      <form
        className="modal wellbeing-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wellbeing-title"
        onSubmit={save}
      >
        <div className="modal-head">
          <div>
            <p className="eyebrow">Wellbeing &amp; safeguards</p>
            <h2 id="wellbeing-title">Minor mode, time limits and quiet hours</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <p className="field-hint">
          These settings stay on this machine and apply to everyone using this Avatar studio. A
          guardian should help set them up on a shared device.
        </p>
        <label className="checkbox-inline wellbeing-toggle">
          <input
            type="checkbox"
            checked={minorMode}
            onChange={(event) => setMinorMode(event.target.checked)}
            disabled={saving}
          />
          <span>
            <strong>Minor mode</strong> — turns off companion-mode chat, blocks new companion
            personas and disables voice cloning; replies also get age-appropriate guidance.
          </span>
        </label>
        <label className="field">
          <span className="field-label">Gentle session time limit</span>
          <select
            value={dailyMinutes}
            onChange={(event) => setDailyMinutes(Number(event.target.value))}
            disabled={saving}
          >
            {DAILY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <span className="field-hint">
            After this much time in one studio session, a gentle break reminder appears. Nothing
            is locked or deleted.
          </span>
        </label>
        <div className="wellbeing-quiet-row">
          <label className="field">
            <span className="field-label">Quiet hours start</span>
            <input
              type="time"
              value={quietStart}
              onChange={(event) => setQuietStart(event.target.value)}
              disabled={saving}
            />
          </label>
          <label className="field">
            <span className="field-label">Quiet hours end</span>
            <input
              type="time"
              value={quietEnd}
              onChange={(event) => setQuietEnd(event.target.value)}
              disabled={saving}
            />
          </label>
          <button
            type="button"
            className="ghost-button small-button"
            onClick={() => {
              setQuietStart('');
              setQuietEnd('');
            }}
            disabled={saving || (!quietStart && !quietEnd)}
          >
            Clear quiet hours
          </button>
        </div>
        <p className="field-hint">
          During quiet hours, reminder notification banners are hidden (they appear again when
          quiet hours end) and the 2-hour break prompt is paused.
          {status.quiet_hours_active ? ' Quiet hours are active right now.' : ''}
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {saved && (
          <p className="wellbeing-saved" role="status">
            Wellbeing settings saved.
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={onClose} disabled={saving}>
            Close
          </button>
          <button type="submit" className="primary-button" disabled={saving}>
            {saving ? 'Saving…' : 'Save wellbeing settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
