import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import type { ComplianceStatus, WellbeingStatus } from '../types';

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
  const [guardianName, setGuardianName] = useState(status.guardian_name ?? '');
  const [guardianContact, setGuardianContact] = useState(status.guardian_contact ?? '');
  const [emergencyContact, setEmergencyContact] = useState(status.emergency_contact ?? '');
  const [guardianConsent, setGuardianConsent] = useState(Boolean(status.guardian_consent));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [compliance, setCompliance] = useState<ComplianceStatus | null>(null);
  const [cnProfile, setCnProfile] = useState(false);

  useEffect(() => {
    api
      .compliance()
      .then((value) => {
        setCompliance(value);
        setCnProfile(value.active);
      })
      .catch(() => undefined);
  }, []);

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
        guardian_name: guardianName.trim(),
        guardian_contact: guardianContact.trim(),
        emergency_contact: emergencyContact.trim(),
        guardian_consent: guardianConsent,
      });
      const updatedCompliance = await api.updateCompliance({
        profile: cnProfile ? 'cn_gb45438' : 'standard',
      });
      setCompliance(updatedCompliance);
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
        <div className="wellbeing-compliance">
          <span className="field-label">Guardian &amp; emergency contacts (stored locally)</span>
          <div className="field-grid">
            <label className="field">
              <span className="field-label">Guardian name</span>
              <input
                value={guardianName}
                onChange={(event) => setGuardianName(event.target.value)}
                maxLength={80}
                placeholder="Parent or guardian"
                disabled={saving}
              />
            </label>
            <label className="field">
              <span className="field-label">Guardian contact</span>
              <input
                value={guardianContact}
                onChange={(event) => setGuardianContact(event.target.value)}
                maxLength={120}
                placeholder="Phone or email"
                disabled={saving}
              />
            </label>
          </div>
          <label className="field">
            <span className="field-label">Emergency contact (optional)</span>
            <input
              value={emergencyContact}
              onChange={(event) => setEmergencyContact(event.target.value)}
              maxLength={160}
              placeholder="Local crisis line or trusted adult"
              disabled={saving}
            />
          </label>
          <label className="checkbox-inline wellbeing-toggle">
            <input
              type="checkbox"
              checked={guardianConsent}
              onChange={(event) => setGuardianConsent(event.target.checked)}
              disabled={saving}
            />
            <span>
              <strong>Guardian consent recorded</strong> — for a child under 14 (未满14周岁).
              Requires guardian name and contact.
            </span>
          </label>
        </div>
        <div className="wellbeing-compliance">
          <span className="field-label">China GB 45438-2025 labelling profile</span>
          <label className="checkbox-inline wellbeing-toggle">
            <input
              type="checkbox"
              checked={cnProfile}
              onChange={(event) => setCnProfile(event.target.checked)}
              disabled={saving}
            />
            <span>
              <strong>CN export profile</strong> — new Presenter renders, previews and video
              replies start with a spoken notice («
              {compliance?.notice_text || '本内容由人工智能生成。'}») and show a 2-second
              opening-frame banner
              {compliance?.opening_banner.label
                ? ` («${compliance.opening_banner.label}»)`
                : ''}
              , on top of the persistent AI-generated label, watermark and AIGC metadata.
            </span>
          </label>
        </div>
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
