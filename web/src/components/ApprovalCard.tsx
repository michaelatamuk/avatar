import { useEffect, useState } from 'react';
import type { PendingAction } from '../types';
import { Button } from '../ui/primitives';

const SAVE_NOTE_TOOL = ['save', 'note'].join('_');

const TOOL_LABELS: Record<string, string> = {
  [SAVE_NOTE_TOOL]: 'Save a note',
  delete_note: 'Delete a note',
  search_notes: 'Search notes',
  create_reminder: 'Schedule a reminder',
  create_task: 'Schedule a reminder',
  cancel_task: 'Cancel a reminder',
  remember: 'Save a memory',
};

export function plainToolTitle(toolName: string): string {
  const mapped = TOOL_LABELS[toolName];
  if (mapped) return mapped;
  const words = toolName.replace(/[_-]+/g, ' ').trim();
  if (!words) return 'Confirm this action';
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function approvalIntent(action: PendingAction): string {
  const title = plainToolTitle(action.tool_name);
  const note = action.arguments?.note;
  if (action.tool_name === SAVE_NOTE_TOOL && typeof note === 'string' && note.trim()) {
    const trimmed = note.trim();
    return `${title}: ${trimmed.length > 90 ? `${trimmed.slice(0, 87)}...` : trimmed}`;
  }
  return title;
}

function riskLabel(risk: string | undefined): string {
  if (risk === 'safe') return 'Read-only';
  if (risk === 'dangerous') return 'High impact';
  return 'Needs your approval';
}

export interface ApprovalCardProps {
  action: PendingAction;
  busy?: boolean;
  onApprove: (args?: Record<string, unknown>) => void;
  onDecline: () => void;
  error?: string | null;
}

/**
 * One approval surface for every assistant tool call. Approvals happen only from a click here;
 * voice and automatic paths never approve an action.
 */
export function ApprovalCard({ action, busy = false, onApprove, onDecline, error }: ApprovalCardProps) {
  const editable =
    typeof action.arguments?.note === 'string' && (action.editable_fields ?? []).includes('note');
  const [noteDraft, setNoteDraft] = useState(
    typeof action.arguments?.note === 'string' ? action.arguments.note : '',
  );
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setNoteDraft(typeof action.arguments?.note === 'string' ? action.arguments.note : '');
    setLocalError(null);
  }, [action]);

  function approve() {
    if (editable) {
      const original = typeof action.arguments?.note === 'string' ? action.arguments.note : '';
      const edited = noteDraft.trim();
      if (!edited) {
        setLocalError('Note text cannot be empty. Edit it or decline.');
        return;
      }
      onApprove(edited === original ? undefined : { ...action.arguments, note: edited });
      return;
    }
    onApprove();
  }

  return (
    <div className="approval-card" role="group" aria-label="Approval required">
      <p className="approval-title">{approvalIntent(action)}</p>
      <p className="approval-summary">{action.summary}</p>
      {editable && (
        <label className="field approval-edit">
          <span className="field-label">Note to save (editable before approving)</span>
          <textarea
            value={noteDraft}
            onChange={(event) => setNoteDraft(event.target.value)}
            rows={2}
            maxLength={2000}
            disabled={busy}
          />
        </label>
      )}
      {(localError || error) && (
        <p className="form-error" role="alert">
          {localError || error}
        </p>
      )}
      <div className="approval-actions">
        <Button size="sm" onClick={approve} disabled={busy}>
          {busy ? 'Working...' : 'Approve once'}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDecline} disabled={busy}>
          Decline
        </Button>
      </div>
      <p className="approval-note">
        Approvals happen on this screen - never by voice or automatically.
      </p>
      <details className="approval-details">
        <summary>Details</summary>
        <dl>
          <div>
            <dt>Tool</dt>
            <dd>{action.tool_name}</dd>
          </div>
          <div>
            <dt>Risk</dt>
            <dd>{riskLabel(action.risk)}</dd>
          </div>
          {action.expires_at && (
            <div>
              <dt>Expires</dt>
              <dd>{action.expires_at}</dd>
            </div>
          )}
          <div>
            <dt>Arguments</dt>
            <dd>
              <code>{JSON.stringify(action.arguments ?? {}, null, 2)}</code>
            </dd>
          </div>
        </dl>
      </details>
    </div>
  );
}
