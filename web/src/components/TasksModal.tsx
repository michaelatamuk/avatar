import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { api } from '../api';
import { formatTime } from '../format';
import type { BackgroundTask, Persona } from '../types';

interface TasksModalProps {
  persona: Persona | null;
  onClose: () => void;
  onChanged?: () => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function defaultDueValue(): string {
  const date = new Date(Date.now() + 30 * 60 * 1000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const STATUS_LABELS: Record<string, string> = {
  scheduled: 'Scheduled',
  done: 'Due',
  cancelled: 'Cancelled',
  failed: 'Failed',
};

export function TasksModal({ persona, onClose, onChanged }: TasksModalProps) {
  const [tasks, setTasks] = useState<BackgroundTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [dueValue, setDueValue] = useState(defaultDueValue);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    try {
      setTasks(await api.tasks());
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose]);

  const counts = useMemo(() => {
    const scheduled = tasks.filter((task) => task.status === 'scheduled').length;
    const due = tasks.filter((task) => task.status === 'done' && !task.acknowledged).length;
    return { scheduled, due };
  }, [tasks]);

  async function create(event: FormEvent) {
    event.preventDefault();
    const cleaned = title.trim();
    if (!cleaned || creating) return;
    const parsed = new Date(dueValue);
    if (Number.isNaN(parsed.getTime())) {
      setError('Pick a valid date and time for the reminder.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const created = await api.createTask({
        title: cleaned,
        due_at: parsed.toISOString(),
        persona_id: persona?.id,
      });
      setTasks((previous) => [created, ...previous]);
      setTitle('');
      setDueValue(defaultDueValue());
      onChanged?.();
    } catch (createError) {
      setError(errorMessage(createError));
    } finally {
      setCreating(false);
    }
  }

  async function cancel(task: BackgroundTask) {
    setBusyId(task.id);
    setError(null);
    try {
      await api.cancelTask(task.id);
      setTasks((previous) =>
        previous.map((item) =>
          item.id === task.id
            ? { ...item, status: 'cancelled', completed_at: new Date().toISOString() }
            : item,
        ),
      );
    } catch (cancelError) {
      setError(errorMessage(cancelError));
    } finally {
      setBusyId(null);
    }
  }

  async function acknowledge(task: BackgroundTask) {
    setBusyId(task.id);
    setError(null);
    try {
      const updated = await api.acknowledgeTask(task.id);
      setTasks((previous) => previous.map((item) => (item.id === task.id ? updated : item)));
      onChanged?.();
    } catch (ackError) {
      setError(errorMessage(ackError));
    } finally {
      setBusyId(null);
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
      <div className="modal tasks-modal" role="dialog" aria-modal="true" aria-labelledby="tasks-title">
        <div className="modal-head">
          <div>
            <p className="eyebrow">Local task centre</p>
            <h2 id="tasks-title">Reminders &amp; tasks</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <p className="field-hint">
          Reminders stay on this machine and appear in the studio when due. An assistant persona
          can also request a reminder — it is created only after you approve it.
        </p>
        <div className="privacy-stats">
          <span>{counts.scheduled} scheduled</span>
          <span>{counts.due} due</span>
          <span>{tasks.length} total</span>
        </div>
        <form className="task-form" onSubmit={create}>
          <label className="field">
            <span className="field-label">Remind me to…</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={300}
              placeholder="e.g. Call mom about Sunday"
              required
            />
          </label>
          <label className="field">
            <span className="field-label">When</span>
            <input
              type="datetime-local"
              value={dueValue}
              onChange={(event) => setDueValue(event.target.value)}
              required
            />
          </label>
          <button type="submit" className="primary-button" disabled={creating || !title.trim()}>
            {creating ? 'Adding…' : 'Add reminder'}
          </button>
        </form>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {loading ? (
          <p className="field-hint">Loading tasks…</p>
        ) : tasks.length === 0 ? (
          <p className="field-hint">No reminders yet.</p>
        ) : (
          <ul className="task-list">
            {tasks.map((task) => (
              <li key={task.id} className={`task-item task-${task.status}`}>
                <div className="task-copy">
                  <span className="task-title">{task.title}</span>
                  <span className="note-meta">
                    {STATUS_LABELS[task.status] ?? task.status} · due {formatTime(task.due_at)}
                    {task.completed_at ? ` · completed ${formatTime(task.completed_at)}` : ''}
                  </span>
                </div>
                <div className="task-actions">
                  {task.status === 'scheduled' && (
                    <button
                      type="button"
                      className="text-button danger-text"
                      onClick={() => void cancel(task)}
                      disabled={busyId === task.id}
                    >
                      {busyId === task.id ? 'Cancelling…' : 'Cancel'}
                    </button>
                  )}
                  {task.status === 'done' && !task.acknowledged && (
                    <button
                      type="button"
                      className="ghost-button small-button"
                      onClick={() => void acknowledge(task)}
                      disabled={busyId === task.id}
                    >
                      {busyId === task.id ? 'Saving…' : 'Dismiss'}
                    </button>
                  )}
                </div>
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
