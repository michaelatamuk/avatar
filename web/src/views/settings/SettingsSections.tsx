import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import { ModelDestinationContent } from '../../components/ModelDestinationDialog';
import { absoluteUrl, copyText, downloadBlob } from '../../download';
import { formatTime } from '../../format';
import { providerStatusLabel } from '../../providerLabel';
import { useCapabilities } from '../../state/CapabilitiesProvider';
import { usePersonas } from '../../state/PersonasProvider';
import { useVoice } from '../../state/VoiceProvider';
import {
  readCalmDefault,
  readRealTalkDefault,
  writeCalmDefault,
  writeRealTalkDefault,
} from '../../state/studioPreferences';
import type {
  AuditEntry,
  Channel,
  EgressPolicy,
  ForgetReceipt,
  PersonaDataSummary,
  ShareLink,
  WellbeingStatus,
} from '../../types';
import { Icon } from '../../ui/Icon';
import { Button, Spinner } from '../../ui/primitives';
import { useToast } from '../../ui/Toast';
import { auditEventLabel, auditSummary } from '../library/libraryUtils';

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

function SectionHeader({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <header className="settings-section-head">
      <p className="stage-kicker">
        <span className="stage-kicker-dot" aria-hidden="true" />
        {eyebrow}
      </p>
      <h2>{title}</h2>
      <p className="field-hint">{description}</p>
    </header>
  );
}

export function CareSection() {
  const { voiceEnabled, toggleVoice } = useVoice();
  const [wellbeing, setWellbeing] = useState<WellbeingStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [dailyMinutes, setDailyMinutes] = useState(0);
  const [quietStart, setQuietStart] = useState('');
  const [quietEnd, setQuietEnd] = useState('');
  const [realTalkDefault, setRealTalkDefault] = useState(() => readRealTalkDefault());
  const [calmDefault, setCalmDefault] = useState(() => readCalmDefault());
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .wellbeing()
      .then((value) => {
        if (cancelled) return;
        setWellbeing(value);
        setDailyMinutes(value.daily_minutes);
        setQuietStart(value.quiet_hours_start);
        setQuietEnd(value.quiet_hours_end);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(errorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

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
        daily_minutes: dailyMinutes,
        quiet_start: start,
        quiet_end: end,
      });
      setWellbeing(updated);
      setSaved(true);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  if (loading && !wellbeing) return <Spinner label="Loading care settings…" />;

  return (
    <div className="settings-section">
      <SectionHeader
        eyebrow="Care"
        title="Replies aloud, gentle breaks and quiet hours"
        description="A calm studio: spoken replies are a preference, breaks are gentle reminders, and nothing is ever locked or deleted when a limit is reached."
      />
      <section className="settings-card" aria-label="Voice and room defaults">
        <span className="field-label">Room defaults</span>
        <label className="checkbox-inline">
          <input type="checkbox" checked={voiceEnabled} onChange={() => toggleVoice()} />
          <span>
            <strong>Replies aloud</strong> — hear persona answers when the voice helper is connected.
          </span>
        </label>
        <label className="checkbox-inline">
          <input
            type="checkbox"
            checked={realTalkDefault}
            onChange={(event) => {
              setRealTalkDefault(event.target.checked);
              writeRealTalkDefault(event.target.checked);
            }}
          />
          <span>
            <strong>Real talk default</strong> — new conversations start with plain, out-of-character replies: the persona
            answers honestly as an AI, without role-play or pressure, and you can toggle it in any room.
          </span>
        </label>
        <label className="checkbox-inline">
          <input
            type="checkbox"
            checked={calmDefault}
            onChange={(event) => {
              setCalmDefault(event.target.checked);
              writeCalmDefault(event.target.checked);
            }}
          />
          <span>
            <strong>Calm mode default</strong> — hide avatar motion and animation; the room menu can
            override it any time.
          </span>
        </label>
      </section>
      <form className="settings-card settings-form" onSubmit={(event) => void save(event)}>
        <span className="field-label">Gentle breaks &amp; quiet hours</span>
        <div className="field">
          <label className="field-label" htmlFor="care-daily-limit">
            Gentle session time limit
          </label>
          <select
            id="care-daily-limit"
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
            After this much time in one session, a gentle break reminder appears. Nothing is locked
            or deleted.
          </span>
        </div>
        <div className="settings-field-row">
          <div className="field">
            <label className="field-label" htmlFor="care-quiet-start">
              Quiet hours start
            </label>
            <input
              id="care-quiet-start"
              type="time"
              value={quietStart}
              onChange={(event) => setQuietStart(event.target.value)}
              disabled={saving}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="care-quiet-end">
              Quiet hours end
            </label>
            <input
              id="care-quiet-end"
              type="time"
              value={quietEnd}
              onChange={(event) => setQuietEnd(event.target.value)}
              disabled={saving}
            />
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setQuietStart('');
              setQuietEnd('');
            }}
            disabled={saving || (!quietStart && !quietEnd)}
          >
            Clear quiet hours
          </Button>
        </div>
        <p className="field-hint">
          During quiet hours, reminder banners are hidden (they return when quiet hours end) and the
          2-hour break prompt is paused.
          {wellbeing?.quiet_hours_active ? ' Quiet hours are active right now.' : ''}
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {saved && (
          <p className="settings-saved" role="status">
            Care settings saved.
          </p>
        )}
        <div className="persona-action-row">
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save care settings'}
          </Button>
        </div>
      </form>
    </div>
  );
}

export function HouseholdSection() {
  const [wellbeing, setWellbeing] = useState<WellbeingStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [minorMode, setMinorMode] = useState(false);
  const [guardianName, setGuardianName] = useState('');
  const [guardianContact, setGuardianContact] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [guardianConsent, setGuardianConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .wellbeing()
      .then((value) => {
        if (cancelled) return;
        setWellbeing(value);
        setMinorMode(value.minor_mode);
        setGuardianName(value.guardian_name ?? '');
        setGuardianContact(value.guardian_contact ?? '');
        setEmergencyContact(value.emergency_contact ?? '');
        setGuardianConsent(Boolean(value.guardian_consent));
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(errorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (guardianConsent && (!guardianName.trim() || !guardianContact.trim())) {
      setError('Guardian consent needs a guardian name and contact, or uncheck it.');
      return;
    }
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const updated = await api.updateWellbeing({
        minor_mode: minorMode,
        guardian_name: guardianName.trim(),
        guardian_contact: guardianContact.trim(),
        emergency_contact: emergencyContact.trim(),
        guardian_consent: guardianConsent,
      });
      setWellbeing(updated);
      setSaved(true);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  if (loading && !wellbeing) return <Spinner label="Loading household settings…" />;

  return (
    <div className="settings-section">
      <SectionHeader
        eyebrow="Household"
        title="Minor mode, guardian and emergency contacts"
        description="These settings stay in your studio and apply to everyone using it. A guardian should help set them up on a shared device."
      />
      <form className="settings-card settings-form" onSubmit={(event) => void save(event)}>
        <label className="checkbox-inline">
          <input type="checkbox" checked={minorMode} onChange={(event) => setMinorMode(event.target.checked)} disabled={saving} />
          <span>
            <strong>Minor mode</strong> — turns off companion-mode chat, blocks new companion personas
            and disables voice cloning; replies also get age-appropriate guidance.
          </span>
        </label>
        <div className="settings-field-row">
          <label className="field">
            <span className="field-label">Guardian name</span>
            <input value={guardianName} onChange={(event) => setGuardianName(event.target.value)} maxLength={80} placeholder="Parent or guardian" disabled={saving} />
          </label>
          <label className="field">
            <span className="field-label">Guardian contact</span>
            <input value={guardianContact} onChange={(event) => setGuardianContact(event.target.value)} maxLength={120} placeholder="Phone or email" disabled={saving} />
          </label>
        </div>
        <label className="field">
          <span className="field-label">Emergency contact (optional)</span>
          <input value={emergencyContact} onChange={(event) => setEmergencyContact(event.target.value)} maxLength={160} placeholder="Local crisis line or trusted adult" disabled={saving} />
        </label>
        <label className="checkbox-inline">
          <input type="checkbox" checked={guardianConsent} onChange={(event) => setGuardianConsent(event.target.checked)} disabled={saving} />
          <span>
            <strong>Guardian consent recorded</strong> — for a child under 14 (未满14周岁). Requires
            guardian name and contact.
          </span>
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {saved && (
          <p className="settings-saved" role="status">
            Household settings saved.
          </p>
        )}
        <div className="persona-action-row">
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save household settings'}
          </Button>
        </div>
      </form>
    </div>
  );
}

export function ComplianceSection() {
  const [compliance, setCompliance] = useState<Awaited<ReturnType<typeof api.compliance>> | null>(null);
  const [cnProfile, setCnProfile] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .compliance()
      .then((value) => {
        if (cancelled) return;
        setCompliance(value);
        setCnProfile(value.active);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(errorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function save() {
    if (saving) return;
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const updated = await api.updateCompliance({ profile: cnProfile ? 'cn_gb45438' : 'standard' });
      setCompliance(updated);
      setCnProfile(updated.active);
      setSaved(true);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  if (loading && !compliance) return <Spinner label="Loading compliance profile…" />;

  return (
    <section className="settings-card" aria-label="China GB 45438-2025 labelling profile">
      <span className="field-label">Compliance profile preview</span>
      <label className="checkbox-inline">
        <input type="checkbox" checked={cnProfile} onChange={(event) => setCnProfile(event.target.checked)} disabled={saving} />
        <span>
          <strong>CN export profile</strong> — new Presenter renders, previews and video replies
          start with a spoken notice («{compliance?.notice_text || '本内容由人工智能生成。'}») and show a
          2-second opening-frame banner
          {compliance?.opening_banner.label ? ` («${compliance.opening_banner.label}»)` : ''}, on top of
          the persistent AI-generated label, watermark and AIGC metadata.
        </span>
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {saved && (
        <p className="settings-saved" role="status">
          Compliance profile saved.
        </p>
      )}
      <div className="persona-action-row">
        <Button size="sm" onClick={() => void save()} disabled={saving}>
          {saving ? 'Saving…' : 'Save compliance profile'}
        </Button>
      </div>
    </section>
  );
}

type ScopeId = 'conversations' | 'memories' | 'knowledge' | 'renders' | 'voice' | 'shares';

const SCOPE_COPY: Record<ScopeId, { label: string; consequence: string }> = {
  conversations: {
    label: 'Conversations',
    consequence:
      'Deletes this persona’s chats (including coach sessions and visitor-channel chats), summaries, scorecards and pending approvals.',
  },
  memories: {
    label: 'Memories',
    consequence:
      'Forgets every saved memory note and pending memory proposal for this persona. Chats and files stay.',
  },
  knowledge: {
    label: 'Documents',
    consequence:
      'Deletes every uploaded knowledge document, its chunks and its search index entries for this persona.',
  },
  renders: {
    label: 'Clips & renders',
    consequence: 'Deletes presenter videos, thumbnails, their files on disk and clip share links.',
  },
  voice: {
    label: 'Voice & photos',
    consequence:
      'Revokes voice consent, deletes the voice sample, removes the portrait photo and deletes clips rendered with this voice. Persona settings and memories stay.',
  },
  shares: {
    label: 'Share links',
    consequence: 'Deletes read-only share links for this persona’s chats and clips.',
  },
};

const SCOPE_ORDER: ScopeId[] = ['conversations', 'memories', 'knowledge', 'voice', 'renders', 'shares'];
const ALL_SCOPES: ScopeId[] = ['conversations', 'memories', 'knowledge', 'renders', 'voice', 'shares'];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DataPrivacySection() {
  const { personas, activePersona } = usePersonas();
  const { showToast } = useToast();
  const [personaId, setPersonaId] = useState(activePersona?.id ?? personas[0]?.id ?? '');
  const persona = personas.find((item) => item.id === personaId) ?? activePersona ?? personas[0] ?? null;
  const [summary, setSummary] = useState<PersonaDataSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyScope, setBusyScope] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [receipts, setReceipts] = useState<ForgetReceipt[]>([]);
  const [exportBusy, setExportBusy] = useState<'archive' | 'report' | null>(null);
  const [backupBusy, setBackupBusy] = useState<'download' | 'restore' | null>(null);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restoreConfirm, setRestoreConfirm] = useState(false);
  const [restoreStatus, setRestoreStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!activePersona && personas[0]) setPersonaId(personas[0].id);
  }, [activePersona, personas]);

  async function refresh(targetId: string) {
    try {
      setSummary(await api.personaDataSummary(targetId));
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!persona?.id) return;
    setLoading(true);
    void refresh(persona.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persona?.id]);

  function scopeDetail(scope: ScopeId, data: PersonaDataSummary): string {
    switch (scope) {
      case 'memories':
        return `${data.scopes.memories} memory note${data.scopes.memories === 1 ? '' : 's'}${
          (data.counts.memory_candidates ?? 0) > 0 ? ` · ${data.counts.memory_candidates} proposed` : ''
        }`;
      case 'knowledge':
        return `${data.scopes.knowledge ?? 0} document${(data.scopes.knowledge ?? 0) === 1 ? '' : 's'}`;
      case 'conversations':
        return `${data.scopes.conversations} conversation${data.scopes.conversations === 1 ? '' : 's'} · ${data.counts.messages} messages`;
      case 'renders':
        return `${data.scopes.renders} clip${data.scopes.renders === 1 ? '' : 's'} · ${formatBytes(data.bytes.renders)}`;
      case 'voice':
        return data.voice.custom
          ? `voice sample · ${formatBytes(data.bytes.voice_sample)} · consent recorded`
          : 'no custom voice on file';
      case 'shares':
        return `${data.scopes.shares} active link${data.scopes.shares === 1 ? '' : 's'}`;
    }
  }

  async function forget(scope: string, scopes: string[]) {
    if (busyScope || !persona) return;
    if (confirming !== scope) {
      setConfirming(scope);
      return;
    }
    setBusyScope(scope);
    setError(null);
    try {
      const receipt = await api.forgetPersonaData(persona.id, scopes);
      setReceipts((previous) => [receipt, ...previous].slice(0, 5));
      setConfirming(null);
      const removed = Object.values(receipt.deleted).reduce((sum, value) => sum + Number(value || 0), 0);
      showToast(`Forgotten: ${removed} item${removed === 1 ? '' : 's'} removed · receipt saved below`, 'success');
      await refresh(persona.id);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusyScope(null);
    }
  }

  async function downloadBackup() {
    if (backupBusy) return;
    setBackupBusy('download');
    setError(null);
    try {
      const { blob, filename } = await api.downloadDataBackup();
      downloadBlob(blob, filename);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBackupBusy(null);
    }
  }

  async function restoreBackup() {
    if (!restoreFile || backupBusy) return;
    if (!restoreConfirm) {
      setRestoreConfirm(true);
      return;
    }
    setBackupBusy('restore');
    setError(null);
    setRestoreStatus(null);
    try {
      const result = await api.restoreDataBackup(restoreFile, true);
      setRestoreStatus(
        `Backup restored: ${result.restored_files} files. Your previous studio folder was kept aside. Reload the page to see it.`,
      );
      setRestoreConfirm(false);
      setRestoreFile(null);
      showToast('Backup restored. Reload the studio to see the restored data.', 'success');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBackupBusy(null);
    }
  }

  async function download(kind: 'archive' | 'report') {
    if (exportBusy) return;
    setExportBusy(kind);
    setError(null);
    try {
      const { blob, filename } = kind === 'archive' ? await api.exportDataArchive() : await api.deletionReport();
      downloadBlob(blob, filename);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setExportBusy(null);
    }
  }

  return (
    <div className="settings-section">
      <SectionHeader
        eyebrow="Data & privacy"
        title="What is stored, and what to forget"
        description="Choose exactly what to forget. Each action deletes the data and records a receipt in your local hash-chained audit log. Data stays in your Avatar home."
      />
      {personas.length > 1 && (
        <label className="field settings-persona-select">
          <span className="field-label">Persona</span>
          <select value={persona?.id ?? ''} onChange={(event) => setPersonaId(event.target.value)}>
            {personas.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} · {item.mode}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading && !summary ? (
        <Spinner label="Loading data summary…" />
      ) : summary && persona ? (
        <>
          <div className="settings-stat-row" aria-label="Stored data summary">
            <span className="settings-stat-chip">{formatBytes(summary.bytes.photo)} photo</span>
            <span className="settings-stat-chip">{formatBytes(summary.bytes.voice_sample)} voice</span>
            <span className="settings-stat-chip">{formatBytes(summary.bytes.renders)} clips</span>
            <span className="settings-stat-chip">{summary.counts.messages} messages</span>
            <span className="settings-stat-chip">{summary.counts.channels} channels</span>
          </div>
          <ul className="settings-scope-list">
            {SCOPE_ORDER.map((scope) => {
              const copy = SCOPE_COPY[scope];
              const confirmingScope = confirming === scope;
              return (
                <li key={scope} className="settings-scope-card">
                  <div>
                    <strong>{copy.label}</strong>
                    <span className="note-meta">{scopeDetail(scope, summary)}</span>
                    <p className="field-hint">{copy.consequence}</p>
                  </div>
                  <div className="library-row-actions">
                    <Button
                      size="sm"
                      variant={confirmingScope ? 'danger' : 'secondary'}
                      disabled={busyScope !== null}
                      onClick={() => void forget(scope, scope === 'voice' ? ['voice', 'photos'] : [scope])}
                    >
                      {busyScope === scope
                        ? 'Forgetting…'
                        : confirmingScope
                          ? `Confirm: forget ${copy.label.toLowerCase()}`
                          : `Forget ${copy.label.toLowerCase()}`}
                    </Button>
                    {confirmingScope && busyScope === null && (
                      <Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>
                        Cancel
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
            <li className="settings-scope-card settings-scope-all">
              <div>
                <strong>All data</strong>
                <span className="note-meta">Everything above at once for {persona.name}</span>
                <p className="field-hint">
                  Forgets conversations, memories, documents, clips, voice sample, portrait photo and
                  share links for this persona. The persona card (name, rules, language) remains
                  until you delete the persona.
                </p>
              </div>
              <div className="library-row-actions">
                <Button
                  size="sm"
                  variant={confirming === 'all' ? 'danger' : 'secondary'}
                  disabled={busyScope !== null}
                  onClick={() => void forget('all', [...ALL_SCOPES, 'photos'])}
                >
                  {busyScope === 'all'
                    ? 'Forgetting…'
                    : confirming === 'all'
                      ? 'Confirm: forget all data'
                      : 'Forget all data'}
                </Button>
                {confirming === 'all' && busyScope === null && (
                  <Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>
                    Cancel
                  </Button>
                )}
              </div>
            </li>
          </ul>
        </>
      ) : null}
      <section className="settings-card" aria-label="Deletion receipts">
        <span className="field-label">Deletion receipts</span>
        {receipts.length === 0 ? (
          <p className="field-hint">Receipts from this session will appear here, each downloadable as JSON.</p>
        ) : (
          <ul className="settings-receipt-list">
            {receipts.map((receipt) => (
              <li key={receipt.receipt_id}>
                <div>
                  <strong>
                    {receipt.scopes.join(', ')} · {formatTime(receipt.created_at)}
                  </strong>
                  <span className="note-meta">
                    {(() => {
                      const total = Object.values(receipt.deleted).reduce((sum, value) => sum + Number(value || 0), 0);
                      const parts = Object.entries(receipt.deleted)
                        .filter(([, value]) => Number(value) > 0)
                        .map(([key, value]) => `${value} ${key.replace(/_/g, ' ')}`);
                      return `${total} item${total === 1 ? '' : 's'} deleted${parts.length ? ` (${parts.join(', ')})` : ''}`;
                    })()}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    downloadBlob(
                      new Blob([JSON.stringify(receipt, null, 2)], { type: 'application/json' }),
                      `forget-receipt-${receipt.receipt_id.slice(0, 8)}.json`,
                    )
                  }
                >
                  Download receipt
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <details className="settings-card settings-advanced">
        <summary>Advanced: data archive &amp; deletion report</summary>
        <p className="field-hint">
          Download a ZIP copy of everything stored in your studio or a JSON deletion report verified
          against the audit hash chain. API keys, tokens, password hashes and signing keys are never
          included.
        </p>
        <div className="persona-action-row">
          <Button size="sm" variant="secondary" disabled={exportBusy !== null} onClick={() => void download('report')}>
            {exportBusy === 'report' ? 'Preparing report…' : 'Deletion report (.json)'}
          </Button>
          <Button size="sm" variant="secondary" disabled={exportBusy !== null} onClick={() => void download('archive')}>
            {exportBusy === 'archive' ? 'Preparing archive…' : 'Download data archive (.zip)'}
          </Button>
        </div>
        <div className="settings-backup-block">
          <span className="field-label">Full studio backup and restore</span>
          <p className="field-hint">
            A backup ZIP contains the studio database plus media, notes and renders with checksums.
            Restoring keeps the current studio folder aside so nothing is lost.
          </p>
          <div className="backup-restore-row">
            <Button
              size="sm"
              variant="secondary"
              disabled={backupBusy !== null}
              onClick={() => void downloadBackup()}
            >
              {backupBusy === 'download' ? 'Preparing backup.' : 'Download full backup (.zip)'}
            </Button>
            <input
              type="file"
              accept=".zip,application/zip"
              aria-label="Backup file to restore"
              onChange={(event) => {
                setRestoreFile(event.target.files?.[0] ?? null);
                setRestoreConfirm(false);
                setRestoreStatus(null);
              }}
            />
            {restoreFile && (
              <Button
                size="sm"
                variant={restoreConfirm ? 'danger' : 'secondary'}
                disabled={backupBusy !== null}
                onClick={() => void restoreBackup()}
              >
                {backupBusy === 'restore'
                  ? 'Restoring...'
                  : restoreConfirm
                    ? 'Confirm: restore backup and keep current folder aside'
                    : 'Restore from backup'}
              </Button>
            )}
          </div>
          {restoreStatus && (
            <p className="settings-saved" role="status">
              {restoreStatus}
            </p>
          )}
        </div>
      </details>
    </div>
  );
}

export function ModelsDeviceSection() {
  const { meta, voiceStatus, liveTransport, mock, voiceReady, lipsyncReady, rendererAvailable, whyUnavailable, refresh, loading } =
    useCapabilities();
  const [egress, setEgress] = useState<EgressPolicy | null>(null);
  const [egressLoading, setEgressLoading] = useState(true);
  const [doctor, setDoctor] = useState<Awaited<ReturnType<typeof api.doctor>> | null>(null);
  const [doctorError, setDoctorError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .egressPolicy()
      .then((value) => {
        if (!cancelled) setEgress(value);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(errorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setEgressLoading(false);
      });
    api
      .doctor()
      .then((value) => {
        if (!cancelled) setDoctor(value);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setDoctorError(errorMessage(caught));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="settings-section">
      <SectionHeader
        eyebrow="Models & device"
        title="Which model runs, and where your requests go"
        description="One page for the language model, voice helper, video renderer and local diagnostics. The demo model replies inside your studio; a connected model receives only the prompts you send."
      />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!meta && loading ? (
        <Spinner label="Loading model settings…" />
      ) : meta ? (
        <section className="settings-card settings-model-card" aria-label="Model & connections">
          <ModelDestinationContent meta={meta} egress={egress} loading={egressLoading} error={error} />
        </section>
      ) : (
        <p className="form-error" role="alert">
          Could not load model settings.
        </p>
      )}
      <div className="settings-status-grid">
        <section className="settings-card">
          <span className="field-label">Language model</span>
          <strong>{mock ? 'Demo model' : providerStatusLabel(meta?.provider)}</strong>
          <p className="field-hint">
            {mock
              ? 'Replies are simulated locally. Connect an OpenAI-compatible model (local or cloud) to use your own AI.'
              : `Connected to ${meta?.provider.llm_model || 'a configured model'} at ${meta?.provider.llm_provider || 'the configured endpoint'}.`}
          </p>
          {mock && (
            <ol className="settings-setup-steps">
              <li>Set the model base URL, model name and API key in your environment.</li>
              <li>Restart the Avatar service so the provider loads.</li>
              <li>Return here — the destination sheet will list the exact host that receives prompts.</li>
            </ol>
          )}
        </section>
        <section className="settings-card">
          <span className="field-label">Voice helper &amp; renderer</span>
          <ul className="settings-status-list">
            <li>
              <span>Voice replies</span>
              <strong>{voiceReady ? 'Ready' : voiceStatus?.configured ? 'Offline' : 'Not configured'}</strong>
            </li>
            <li>
              <span>Speech recognition</span>
              <strong>{voiceStatus?.available && voiceStatus.stt ? 'Ready' : 'Offline'}</strong>
            </li>
            <li>
              <span>Video renderer</span>
              <strong>{rendererAvailable ? 'Ready' : lipsyncReady ? 'Partial' : 'Not connected'}</strong>
            </li>
            <li>
              <span>Live transport</span>
              <strong>{String((liveTransport as { mode?: string } | null)?.mode ?? 'unavailable')}</strong>
            </li>
          </ul>
          <p className="field-hint">{whyUnavailable.voice ?? 'Voice replies are available.'}</p>
          <p className="field-hint">{whyUnavailable.renderer ?? 'Presenter rendering is available.'}</p>
          <Button size="sm" variant="secondary" onClick={() => void refresh()}>
            Refresh status
          </Button>
        </section>
      </div>
      <section className="settings-card" aria-label="Local diagnostics">
        <div className="settings-doctor-head">
          <div>
            <span className="field-label">Local diagnostics</span>
            <strong>
              {doctor ? `Overall: ${doctor.status}` : doctorError ? 'Diagnostics unavailable' : 'Running checks…'}
            </strong>
          </div>
          {doctor?.summary && (
            <span className="note-meta">
              {doctor.summary.ok ?? 0} ok · {doctor.summary.warn ?? 0} warn · {doctor.summary.fail ?? 0} fail ·{' '}
              {doctor.summary.skip ?? 0} skipped
            </span>
          )}
        </div>
        {doctorError && <p className="field-hint">{doctorError}</p>}
        {doctor && doctor.checks.length > 0 && (
          <ul className="settings-doctor-list">
            {doctor.checks.map((check) => (
              <li key={check.id} className={`status-${check.status}`}>
                <span className="settings-doctor-dot" aria-hidden="true" />
                <div>
                  <strong>{check.label}</strong>
                  <span className="note-meta">{check.detail}</span>
                </div>
                <span className="library-chip library-chip-muted">{check.status}</span>
              </li>
            ))}
          </ul>
        )}
        {meta && doctor && (
          <p className="note-meta">
            {meta.app} v{meta.version} · diagnostics generated {doctor.generated_at ? formatTime(doctor.generated_at) : 'now'}
          </p>
        )}
      </section>
    </div>
  );
}

export function PublishingSection() {
  return (
    <div className="settings-section">
      <SectionHeader
        eyebrow="Publishing & compliance"
        title="Labels, provenance and regional profiles"
        description="Everything you publish from Avatar carries an AI-generated label. Choose a regional profile when an export format requires an extra spoken notice and opening banner."
      />
      <div className="settings-status-grid">
        <section className="settings-card">
          <span className="field-label">AI-label defaults</span>
          <strong>Labelled by default</strong>
          <p className="field-hint">
            Presenter clips, previews and video replies include a visible AI-generated label,
            watermark, AIGC metadata and a signed provenance manifest. Shared pages show the AI label
            at the top.
          </p>
          <Link className="text-button" to="/library?tab=receipts">
            See receipts in Library
          </Link>
        </section>
        <section className="settings-card">
          <span className="field-label">Share defaults</span>
          <strong>Private until you share</strong>
          <p className="field-hint">
            Nothing is public by default. Share links can be protected, expire, limit views and be
            revoked at any time from Library → Shares.
          </p>
          <Link className="text-button" to="/settings/sharing">
            Open Sharing settings
          </Link>
        </section>
      </div>
      <ComplianceSection />
    </div>
  );
}

export function ChannelsSection() {
  const { personas, activePersona } = usePersonas();
  const [personaId, setPersonaId] = useState(activePersona?.id ?? personas[0]?.id ?? '');
  const persona = personas.find((item) => item.id === personaId) ?? activePersona ?? personas[0] ?? null;
  const [channels, setChannels] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('Website chat');
  const [title, setTitle] = useState('');
  const [welcome, setWelcome] = useState('');
  const [origins, setOrigins] = useState('');
  const [cidrs, setCidrs] = useState('');
  const [rateLimit, setRateLimit] = useState('0');
  const [maxConcurrent, setMaxConcurrent] = useState('0');
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [abilitiesJson, setAbilitiesJson] = useState('');
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<Channel | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [rotateConfirmId, setRotateConfirmId] = useState<string | null>(null);

  useEffect(() => {
    if (!persona && personas[0]) setPersonaId(personas[0].id);
  }, [persona, personas]);

  useEffect(() => {
    if (!persona?.id) return undefined;
    let cancelled = false;
    setLoading(true);
    api
      .channels(persona.id)
      .then((items) => {
        if (!cancelled) setChannels(items);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(errorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [persona?.id]);

  function snippet(channel: Channel): string {
    return `<script src="${absoluteUrl('/embed.js')}" async></script>\n<avatar-stage token="${channel.token}"></avatar-stage>`;
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!persona || creating) return;
    let abilities: { name: string; description: string; approval_required: boolean }[] = [];
    if (abilitiesJson.trim()) {
      try {
        const parsed = JSON.parse(abilitiesJson) as unknown;
        if (!Array.isArray(parsed)) throw new Error('Abilities must be a JSON array');
        abilities = parsed.map((item) => ({
          name: String((item as { name?: unknown }).name ?? ''),
          description: String((item as { description?: unknown }).description ?? ''),
          approval_required: (item as { approval_required?: unknown }).approval_required !== false,
        }));
      } catch (parseError) {
        setError(`Abilities JSON: ${errorMessage(parseError)}`);
        return;
      }
    }
    setCreating(true);
    setError(null);
    try {
      const channel = await api.createChannel({
        persona_id: persona.id,
        name: name.trim() || 'Website chat',
        title: title.trim(),
        welcome: welcome.trim(),
        allowed_origins: origins.trim(),
        allowed_cidrs: cidrs.trim(),
        rate_limit_per_minute: Number(rateLimit) || 0,
        max_concurrent: Number(maxConcurrent) || 0,
        voice_enabled: voiceEnabled,
        abilities,
      });
      setChannels((previous) => [channel, ...previous]);
      setCreated(channel);
      setTitle('');
      setWelcome('');
      setOrigins('');
      setCidrs('');
      setRateLimit('0');
      setMaxConcurrent('0');
      setAbilitiesJson('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function toggle(channel: Channel) {
    setBusyId(channel.id);
    setError(null);
    try {
      const updated = await api.updateChannel(channel.id, { active: !channel.active });
      setChannels((previous) => previous.map((item) => (item.id === updated.id ? updated : item)));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  }

  async function rotate(channel: Channel) {
    if (rotateConfirmId !== channel.id) {
      setRotateConfirmId(channel.id);
      return;
    }
    setBusyId(channel.id);
    setError(null);
    try {
      const updated = await api.rotateChannel(channel.id);
      setChannels((previous) =>
        previous.map((item) => (item.id === updated.id ? updated : item)),
      );
      if (created?.id === updated.id) setCreated(updated);
      setRotateConfirmId(null);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(channelId: string) {
    if (busyId !== channelId) {
      setBusyId(channelId);
      return;
    }
    setError(null);
    try {
      await api.deleteChannel(channelId);
      setChannels((previous) => previous.filter((item) => item.id !== channelId));
      if (created?.id === channelId) setCreated(null);
      setBusyId(null);
    } catch (caught) {
      setError(errorMessage(caught));
      setBusyId(null);
    }
  }

  return (
    <section className="settings-card settings-channels" id="channels" aria-label="Channels">
      <div className="settings-section-head settings-section-head-inline">
        <div>
          <span className="field-label">Visitor channels</span>
          <strong>Embed a persona on another site</strong>
          <p className="field-hint">
            Create a channel, copy the snippet and paste it where the persona should greet visitors.
            Channels start active only with the origins or network you allow.
          </p>
        </div>
      </div>
      {personas.length > 1 && (
        <label className="field settings-persona-select">
          <span className="field-label">Persona</span>
          <select value={persona?.id ?? ''} onChange={(event) => setPersonaId(event.target.value)}>
            {personas.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} · {item.mode}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <form className="settings-form" onSubmit={(event) => void create(event)}>
        <div className="settings-field-row">
          <label className="field">
            <span className="field-label">Channel name</span>
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} />
          </label>
          <label className="field">
            <span className="field-label">Where it will live</span>
            <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} placeholder="e.g. Course landing page" />
          </label>
        </div>
        <label className="field">
          <span className="field-label">Welcome message</span>
          <textarea value={welcome} onChange={(event) => setWelcome(event.target.value)} rows={2} maxLength={500} placeholder="Hi! Ask me about the course." />
        </label>
        <details className="settings-advanced">
          <summary>Advanced: origins, network and abilities</summary>
          <label className="field">
            <span className="field-label">Allowed origins</span>
            <input value={origins} onChange={(event) => setOrigins(event.target.value)} placeholder="https://example.com" />
          </label>
          <label className="field">
            <span className="field-label">Allowed CIDRs (optional)</span>
            <input value={cidrs} onChange={(event) => setCidrs(event.target.value)} placeholder="127.0.0.1/32" />
          </label>
          <div className="settings-field-row">
            <label className="field">
              <span className="field-label">Rate limit per minute</span>
              <input type="number" min={0} value={rateLimit} onChange={(event) => setRateLimit(event.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Max concurrent</span>
              <input type="number" min={0} value={maxConcurrent} onChange={(event) => setMaxConcurrent(event.target.value)} />
            </label>
          </div>
          <label className="checkbox-inline">
            <input type="checkbox" checked={voiceEnabled} onChange={(event) => setVoiceEnabled(event.target.checked)} />
            <span>Allow voice replies on this channel</span>
          </label>
          <label className="field">
            <span className="field-label">Abilities (JSON array)</span>
            <textarea value={abilitiesJson} onChange={(event) => setAbilitiesJson(event.target.value)} rows={2} placeholder='[{"name":"book","description":"Book a call","approval_required":true}]' />
          </label>
        </details>
        <div className="persona-action-row">
          <Button type="submit" disabled={creating || !persona}>
            {creating ? 'Creating…' : 'Create channel'}
          </Button>
        </div>
      </form>
      {created && (
        <div className="channel-snippet-card" role="status">
          <span className="field-label">Snippet for {created.name}</span>
          <pre className="channel-snippet"><code>{snippet(created)}</code></pre>
          <div className="persona-action-row">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void copyText(snippet(created)).then((ok) => setCopied(ok));
              }}
            >
              {copied ? 'Snippet copied' : 'Copy snippet'}
            </Button>
            <Link className="text-button" to={`/settings/sharing`}>
              See active shares
            </Link>
          </div>
        </div>
      )}
      {loading ? (
        <Spinner label="Loading channels…" />
      ) : channels.length === 0 ? (
        <p className="field-hint">No channels yet for {persona?.name ?? 'this persona'}.</p>
      ) : (
        <ul className="settings-channel-list">
          {channels.map((channel) => (
            <li key={channel.id} className="settings-channel-card">
              <div>
                <strong>{channel.name}</strong>
                <span className="note-meta">
                  {channel.title || 'No page title'} · {channel.active ? 'active' : 'paused'} ·{' '}
                  {channel.embed_path}
                </span>
                <code className="channel-token">token {channel.token.slice(0, 8)}…</code>
                <details className="channel-snippet-details">
                  <summary>Show embed snippet</summary>
                  <pre className="channel-snippet"><code>{snippet(channel)}</code></pre>
                </details>
              </div>
              <div className="library-row-actions">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    void copyText(snippet(channel)).then((ok) => setCopiedId(ok ? channel.id : null));
                  }}
                >
                  {copiedId === channel.id ? 'Snippet copied' : 'Copy snippet'}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busyId === channel.id}
                  onClick={() => void rotate(channel)}
                >
                  {rotateConfirmId === channel.id ? 'Confirm rotate' : 'Rotate token'}
                </Button>
                <Button size="sm" variant="secondary" disabled={busyId === channel.id} onClick={() => void toggle(channel)}>
                  {channel.active ? 'Pause' : 'Activate'}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busyId !== null && busyId !== channel.id}
                  onClick={() => void remove(channel.id)}
                >
                  {busyId === channel.id ? 'Confirm delete' : 'Delete'}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function SharingSection() {
  const { showToast } = useToast();
  const [shares, setShares] = useState<ShareLink[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .shares()
      .then((items) => {
        if (!cancelled) setShares(items);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(errorMessage(caught));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function revoke(shareId: string) {
    setBusyId(shareId);
    setError(null);
    try {
      await api.revokeShare(shareId);
      setShares((previous) => previous?.map((item) => (item.id === shareId ? { ...item, revoked: true } : item)) ?? []);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  }

  const active = (shares ?? []).filter((share) => !share.revoked);

  return (
    <div className="settings-section">
      <SectionHeader
        eyebrow="Sharing"
        title="Active share links and visitor channels"
        description="Share links are read-only pages with the AI label on top. Visitor channels embed a persona on a site you control."
      />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <section className="settings-card" aria-label="Active share links">
        <span className="field-label">Active share links</span>
        {!shares ? (
          <Spinner label="Loading share links…" />
        ) : active.length === 0 ? (
          <p className="field-hint">
            No active share links. Create one from a clip result or from Library → Shares.
          </p>
        ) : (
          <ul className="settings-share-list">
            {active.map((share) => {
              const url = absoluteUrl(share.url || `/share/${share.token}`);
              return (
                <li key={share.id}>
                  <div>
                    <strong>{share.label || `${share.resource_type} · ${share.resource_id}`}</strong>
                    <span className="note-meta">
                      {share.resource_type} · {share.views} views
                      {share.protected ? ' · protected' : ''}
                    </span>
                    <code className="library-share-url">{url}</code>
                  </div>
                  <div className="library-row-actions">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        void copyText(url).then((ok) =>
                          showToast(ok ? 'Link copied' : 'Could not copy the link', ok ? 'success' : 'error'),
                        );
                      }}
                    >
                      Copy link
                    </Button>
                    <a className="text-button" href={url} target="_blank" rel="noreferrer">
                      Open
                    </a>
                    <Button size="sm" variant="ghost" disabled={busyId === share.id} onClick={() => void revoke(share.id)}>
                      Revoke
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <Link className="text-button" to="/library?tab=shares">
          Open Library → Shares to create a link
        </Link>
      </section>
      <ChannelsSection />
    </div>
  );
}

export function SecurityAuditSection() {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verify, setVerify] = useState<Awaited<ReturnType<typeof api.auditVerify>> | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .audit(150)
      .then((items) => {
        if (!cancelled) setEntries(items);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(errorMessage(caught));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries ?? [];
    return (entries ?? []).filter((entry) =>
      `${entry.event} ${auditEventLabel(entry.event)} ${auditSummary(entry)}`.toLowerCase().includes(q),
    );
  }, [entries, query]);

  async function runVerify() {
    setVerifying(true);
    setError(null);
    try {
      setVerify(await api.auditVerify());
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setVerifying(false);
    }
  }

  async function exportLog() {
    setExporting(true);
    setError(null);
    try {
      const { blob, filename } = await api.auditExport();
      downloadBlob(blob, filename);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setExporting(false);
    }
  }

  const verifiedValue =
    verify?.verified ?? (typeof verify?.ok === 'boolean' ? verify.ok : undefined);

  return (
    <div className="settings-section">
      <SectionHeader
        eyebrow="Security & audit"
        title="Local hash-chained activity log"
        description="Every approved action, settings change and outbound destination is recorded locally. Verify the chain or export the complete log as JSON Lines."
      />
      <div className="settings-card settings-audit-tools">
        <div className="persona-action-row">
          <Button size="sm" variant="secondary" onClick={() => void runVerify()} disabled={verifying}>
            {verifying ? 'Verifying…' : 'Verify hash chain'}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => void exportLog()} disabled={exporting}>
            {exporting ? 'Preparing…' : 'Export audit log'}
          </Button>
        </div>
        {verify && (
          <p className="settings-saved" role="status">
            {verifiedValue === false
              ? 'Audit chain verification failed — inspect the exported log.'
              : 'Audit chain verified'}
            {typeof verify.entries === 'number' ? ` · ${verify.entries} entries` : ''}
            {typeof verify.tail_hash === 'string' && verify.tail_hash
              ? ` · tail ${verify.tail_hash.slice(0, 12)}…`
              : ''}
          </p>
        )}
        <label className="field library-search">
          <span className="field-label">Filter audit events</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} type="search" placeholder="e.g. render, share, persona" />
        </label>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!entries ? (
        <Spinner label="Loading audit log…" />
      ) : filtered.length === 0 ? (
        <p className="field-hint">No audit entries match this filter.</p>
      ) : (
        <ul className="settings-audit-list">
          {filtered.map((entry, index) => (
            <li key={`${entry.ts}-${index}`} className="settings-audit-card">
              <div>
                <strong>{auditEventLabel(entry.event)}</strong>
                <span className="note-meta">
                  {formatTime(entry.ts)} · {entry.event}
                </span>
                <p className="field-hint">{auditSummary(entry)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function AnalyticsSection() {
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof api.analyticsSummary>> | null>(null);
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  async function refresh(period = days) {
    setLoading(true);
    setError(null);
    try {
      setSummary(await api.analyticsSummary(period));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh(30);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function toggleEnabled(enabled: boolean) {
    setBusy('toggle');
    setError(null);
    setSaved(null);
    try {
      await api.setAnalyticsEnabled(enabled);
      setSaved(enabled ? 'Local insights enabled on this studio.' : 'Local insights disabled.');
      await refresh(days);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  async function clear() {
    setBusy('clear');
    setError(null);
    setSaved(null);
    try {
      const result = await api.clearAnalytics();
      setSaved(`Cleared ${result.deleted} local event${result.deleted === 1 ? '' : 's'}.`);
      await refresh(days);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  async function exportCsv() {
    setBusy('csv');
    setError(null);
    try {
      const { blob, filename } = await api.analyticsCsv(days);
      downloadBlob(blob, filename);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="settings-section">
      <SectionHeader
        eyebrow="Local insights"
        title="Private analytics for your own studio"
        description="See which topics and shared pages get attention. Events are counted only in your local SQLite database, stay off by default, and never leave your studio."
      />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {saved && (
        <p className="settings-saved" role="status">
          {saved}
        </p>
      )}
      <section className="settings-card">
        <label className="checkbox-inline">
          <input
            type="checkbox"
            checked={Boolean(summary?.enabled)}
            disabled={busy !== null || !summary}
            onChange={(event) => void toggleEnabled(event.target.checked)}
          />
          <span>
            <strong>Record local insights</strong> - share views, embed opens and messages, live
            calls and minutes, stored only in this studio.
          </span>
        </label>
        <div className="settings-field-row">
          <label className="field">
            <span className="field-label">Period</span>
            <select
              value={days}
              onChange={(event) => {
                const next = Number(event.target.value);
                setDays(next);
                void refresh(next);
              }}
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
          </label>
          <div className="persona-action-row">
            <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void exportCsv()}>
              {busy === 'csv' ? 'Preparing CSV...' : 'Export CSV'}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy !== null || !summary} onClick={() => void clear()}>
              {busy === 'clear' ? 'Clearing...' : 'Clear local events'}
            </Button>
          </div>
        </div>
      </section>
      {loading && !summary ? (
        <Spinner label="Loading local insights..." />
      ) : summary ? (
        <>
          <div className="settings-stat-row" aria-label="Local insights summary">
            <span className="settings-stat-chip">{summary.total_events} events</span>
            <span className="settings-stat-chip">{summary.share_views} share views</span>
            <span className="settings-stat-chip">{summary.embed_opens} embed opens</span>
            <span className="settings-stat-chip">{summary.embed_messages} embed messages</span>
            <span className="settings-stat-chip">{summary.live_calls} live calls</span>
            <span className="settings-stat-chip">{summary.call_minutes} call minutes</span>
          </div>
          <div className="settings-status-grid">
            <section className="settings-card" aria-label="Top questions">
              <span className="field-label">Top questions</span>
              {summary.top_questions.length === 0 ? (
                <p className="field-hint">No questions recorded in this period yet.</p>
              ) : (
                <ul className="settings-link-list">
                  {summary.top_questions.slice(0, 8).map((item) => (
                    <li key={item.question}>
                      <span>{item.question}</span>
                      <strong>{item.count}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="settings-card" aria-label="Activity by persona">
              <span className="field-label">Activity by persona</span>
              {summary.by_persona.length === 0 ? (
                <p className="field-hint">No persona activity recorded in this period yet.</p>
              ) : (
                <ul className="settings-link-list">
                  {summary.by_persona.map((row) => (
                    <li key={row.persona_id}>
                      <span>
                        {row.persona_name}: {row.share_views} share views, {row.embed_messages} embed
                        messages, {row.live_calls} live calls
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      ) : null}
      <p className="field-hint">
        Local insights are stored in your studio database only. Avatar sends no product analytics
        to external services.
      </p>
    </div>
  );
}

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

function useInstallPrompt() {
  const [deferred, setDeferred] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);
  async function install() {
    if (!deferred) return;
    try {
      await deferred.prompt();
      await deferred.userChoice.catch(() => undefined);
    } finally {
      setDeferred(null);
    }
  }
  return { canInstall: Boolean(deferred), installed, install };
}

export function InstallSection() {
  const { canInstall, installed, install } = useInstallPrompt();
  return (
    <div className="settings-section">
      <SectionHeader
        eyebrow="Install app"
        title="Put Avatar on your desktop or phone"
        description="Avatar is a Progressive Web App. Install it for a full-screen studio without browser chrome; your data stays in the studio."
      />
      <section className="settings-card">
        <span className="field-label">Install status</span>
        <strong>{installed ? 'Installed' : canInstall ? 'Ready to install' : 'Available from your browser menu'}</strong>
        <p className="field-hint">
          {installed
            ? 'Avatar is installed on this device.'
            : canInstall
              ? 'Use the Install app button to add Avatar to this device.'
              : 'If your browser supports installing web apps, look for “Install app” or “Add to Home Screen” in the address bar or browser menu.'}
        </p>
        <div className="persona-action-row">
          {canInstall ? (
            <Button onClick={() => void install()}>Install app</Button>
          ) : (
            <Button variant="secondary" disabled title="Install prompt is not available in this browser session">
              Install app
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}

export function AboutSection() {
  const { meta, auth, providerLabel } = useCapabilities();
  const { canInstall, installed, install } = useInstallPrompt();
  return (
    <div className="settings-section">
      <SectionHeader
        eyebrow="About"
        title="Avatar · private persona studio"
        description="A self-hosted studio for answering personas with a face, voice, memory and rules. Built for independent coaches, educators and creators."
      />
      <div className="settings-status-grid">
        <section className="settings-card">
          <span className="field-label">Version &amp; model</span>
          <ul className="settings-status-list">
            <li>
              <span>Version</span>
              <strong>{meta?.version ?? '0.1.0'}</strong>
            </li>
            <li>
              <span>Model status</span>
              <strong>{providerLabel}</strong>
            </li>
            <li>
              <span>Provider</span>
              <strong>{meta?.provider.mock ? 'Built-in demo' : meta?.provider.llm_provider ?? 'Not configured'}</strong>
            </li>
            <li>
              <span>Runtime</span>
              <strong>{auth?.auth_mode === 'accounts' ? 'Accounts mode' : 'Local mode'}</strong>
            </li>
          </ul>
        </section>
        <section className="settings-card">
          <span className="field-label">Install app</span>
          <strong>{installed ? 'Installed on this device' : canInstall ? 'Installable now' : 'Browser install menu'}</strong>
          <p className="field-hint">
            Add Avatar to your desktop or home screen for a full-screen studio.
          </p>
          <div className="persona-action-row">
            <Button size="sm" onClick={() => void install()} disabled={!canInstall || installed}>
              {installed ? 'Installed' : 'Install app'}
            </Button>
            <Link className="text-button" to="/settings/install">
              Install details
            </Link>
          </div>
        </section>
      </div>
      <section className="settings-card">
        <span className="field-label">Guides &amp; public pages</span>
        <ul className="settings-link-list">
          <li>
            <a className="text-button" href="/accessibility" target="_blank" rel="noreferrer">
              Accessibility statement
            </a>
          </li>
          <li>
            <Link className="text-button" to="/verify">
              Verify provenance of a file
            </Link>
          </li>
          <li>
            <Link className="text-button" to="/labs">
              Labs &amp; API integrations
            </Link>
          </li>
          <li>
            <Link className="text-button" to="/settings/models">
              Models &amp; device details
            </Link>
          </li>
        </ul>
        <p className="field-hint">
          Conversations, memories, documents, photos, voice samples and renders stay in your Avatar
          home unless you configure a model endpoint, connector or share link.
        </p>
      </section>
    </div>
  );
}

export function AccountSection() {
  const { auth, refresh } = useCapabilities();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function logout() {
    setBusy(true);
    setError(null);
    try {
      await api.authLogout();
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="settings-section">
      <SectionHeader
        eyebrow="Account"
        title="Who can open this studio"
        description="Local mode needs no account. Accounts mode protects a hosted studio with a first-owner account stored on this server."
      />
      <section className="settings-card">
        <span className="field-label">Sign-in mode</span>
        <strong>{auth?.auth_mode === 'accounts' ? 'Accounts mode' : 'Local mode'}</strong>
        {auth?.auth_mode === 'accounts' ? (
          <>
            <p className="field-hint">
              Signed in as <strong>{auth.user?.username ?? 'owner'}</strong>. Signing out returns to
              the login screen; conversations and studio data stay on this server.
              {auth.registration_open ? ' New accounts can still register.' : ' Registration is closed by the owner.'}
            </p>
            <div className="persona-action-row">
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => void logout()}>
                {busy ? 'Signing out…' : 'Sign out'}
              </Button>
            </div>
          </>
        ) : (
          <p className="field-hint">
            This studio runs locally without an account. Anyone who can reach the network
            address can use it; put it behind a private network or reverse proxy if you share the
            host.
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </section>
    </div>
  );
}

export function SettingsUnavailable({ label }: { label: string }) {
  return (
    <section className="settings-card">
      <Icon name="sparkles" size={20} />
      <span className="field-label">{label}</span>
    </section>
  );
}
