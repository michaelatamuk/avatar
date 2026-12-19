import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api';
import { ShareDialog } from '../../components/ShareDialog';
import { absoluteUrl, copyText, downloadBlob } from '../../download';
import { formatTime } from '../../format';
import { StagePresence } from '../../shell/StagePresence';
import { personaRoleLabel } from '../../shell/personaRole';
import { useConversations } from '../../state/ConversationsProvider';
import { usePersonas } from '../../state/PersonasProvider';
import type {
  AuditEntry,
  BackgroundTask,
  Conversation,
  RenderJob,
  SavedNote,
  ShareLink,
} from '../../types';
import { Icon } from '../../ui/Icon';
import { Button, Spinner, Tabs } from '../../ui/primitives';
import { useToast } from '../../ui/Toast';
import { GENERAL_THREAD_LABEL, isGeneralThread } from '../ask/askMarkers';
import { jobStatusLabel } from '../present/presentUtils';
import { readLibraryCache, writeLibraryCache } from './libraryCache';
import {
  LIBRARY_TABS,
  auditEventLabel,
  auditSummary,
  conversationWorkspace,
  formatDueDate,
  groupConversationsByPersona,
  normalizeLibraryTab,
  type LibraryTabId,
} from './libraryUtils';

function LibraryEmpty({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: { to: string; label: string };
}) {
  return (
    <div className="library-empty">
      <span className="library-empty-mark" aria-hidden="true">
        <Icon name="sparkles" size={24} />
      </span>
      <h2>{title}</h2>
      <p className="field-hint">{description}</p>
      {action && (
        <Link className="ui-button ui-button-secondary" to={action.to}>
          {action.label}
        </Link>
      )}
    </div>
  );
}

function ClipsPanel() {
  const [jobs, setJobs] = useState<RenderJob[] | null>(null);
  const [offlineCopy, setOfflineCopy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { personas } = usePersonas();

  useEffect(() => {
    let cancelled = false;
    api
      .presenterJobs()
      .then((items) => {
        if (cancelled) return;
        setJobs(items);
        setOfflineCopy(false);
        writeLibraryCache('clips', items);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        const cached = readLibraryCache<RenderJob[]>('clips');
        if (cached) {
          setJobs(cached);
          setOfflineCopy(true);
        } else {
          setError(caught instanceof Error ? caught.message : 'Could not load clips.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const personaName = (id: string) => personas.find((persona) => persona.id === id)?.name ?? 'Persona';

    if (error) return <p className="form-error" role="alert">{error}</p>;
  if (!jobs) return <Spinner label="Loading clips..." />;
  if (jobs.length === 0) {
    return (
      <LibraryEmpty
        title="No clips yet"
        description="Turn a script into a labelled talking-head clip and it will appear here."
        action={{ to: '/present', label: 'Go to Present' }}
      />
    );
  }
  return (
    <>
    {offlineCopy && (<p className="library-offline-note" role="status">Offline copy: showing clips saved on this device.</p>)}
    <div
      data-offline={offlineCopy ? "true" : undefined} className="present-clip-grid library-clip-grid">
      {jobs.map((job) => (
        <article key={job.id} className={`present-clip-card status-${job.status}`}>
          <Link className="present-clip-thumb" to={`/present/${job.id}`} aria-label={`Open clip ${job.title}`}>
            {job.thumbnail_url ? (
              <img src={job.thumbnail_url} alt="" />
            ) : (
              <span className="present-clip-thumb-fallback" aria-hidden="true">
                <Icon name="play" size={28} />
              </span>
            )}
            <span className={`present-clip-status status-${job.status}`}>{jobStatusLabel(job.status)}</span>
          </Link>
          <div className="present-clip-copy">
            <strong>{job.title}</strong>
            <span className="note-meta">
              {personaName(job.persona_id)} · {job.style || 'neutral'} · {formatTime(job.updated_at || job.created_at)}
            </span>
            {job.aspect && job.aspect !== 'original' && (
              <span className="library-chip">{job.aspect}</span>
            )}
          </div>
          <div className="present-clip-actions">
            <Link className="text-button" to={`/present/${job.id}`}>
              Open
            </Link>
          </div>
        </article>
      ))}
    </div>
    </>
  );
}

function ChatsPanel() {
  const { conversations, renameConversation, deleteConversation } = useConversations();
  const { personas } = usePersonas();
  const [search, setSearch] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const groups = useMemo(
    () => groupConversationsByPersona(conversations, personas, search),
    [conversations, personas, search],
  );

  async function saveRename(conversation: Conversation) {
    const next = renameValue.trim();
    if (!next) return;
    setBusyId(conversation.id);
    setError(null);
    try {
      await renameConversation(conversation.id, next);
      setRenamingId(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not rename the conversation.');
    } finally {
      setBusyId(null);
    }
  }

  async function remove(conversation: Conversation) {
    setBusyId(conversation.id);
    setError(null);
    try {
      await deleteConversation(conversation.id);
      setConfirmingId(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not delete the conversation.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="library-chats">
      <div className="library-search-row">
        <label className="field library-search">
          <span className="field-label">Search chats</span>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by title or persona"
            type="search"
          />
        </label>
        <span className="note-meta">
          {conversations.length} conversation{conversations.length === 1 ? '' : 's'}
        </span>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {groups.length === 0 ? (
        <LibraryEmpty
          title={search.trim() ? 'No chats match that search' : 'No conversations yet'}
          description={
            search.trim()
              ? 'Try a shorter word or clear the search to see every chat.'
              : 'Talk, practise or ask a question and your history will live here.'
          }
          action={search.trim() ? undefined : { to: '/chat', label: 'Open Talk' }}
        />
      ) : (
        groups.map((group) => (
          <section key={group.personaId} className="library-chat-group" aria-label={`Chats with ${group.personaName}`}>
            <div className="library-group-head">
              <span className="eyebrow">{group.personaName}</span>
              <span className="note-meta">{group.conversations.length}</span>
            </div>
            <ul className="library-chat-list">
              {group.conversations.map((conversation) => {
                const target = conversationWorkspace(conversation);
                const renaming = renamingId === conversation.id;
                return (
                  <li key={conversation.id} className="library-chat-row">
                    <div className="library-chat-copy">
                      {renaming ? (
                        <div className="library-rename-row">
                          <input
                            aria-label={`New title for ${conversation.title}`}
                            value={renameValue}
                            onChange={(event) => setRenameValue(event.target.value)}
                            maxLength={120}
                          />
                          <Button
                            size="sm"
                            disabled={busyId === conversation.id || !renameValue.trim()}
                            onClick={() => void saveRename(conversation)}
                          >
                            Save
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setRenamingId(null)}>
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <>
                          <strong>{conversation.title || 'Untitled conversation'}</strong>
                          <span className="note-meta">
                            {formatTime(conversation.updated_at)} · {conversation.mode}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="library-row-actions">
                      <Link className="text-button" to={target.to}>
                        {target.label}
                      </Link>
                      {!renaming && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setRenamingId(conversation.id);
                            setRenameValue(conversation.title);
                          }}
                        >
                          Rename
                        </Button>
                      )}
                      {confirmingId === conversation.id ? (
                        <>
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={busyId === conversation.id}
                            onClick={() => void remove(conversation)}
                          >
                            Confirm delete
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setConfirmingId(null)}>
                            Keep
                          </Button>
                        </>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmingId(conversation.id)}
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

function NotesSection() {
  const [notes, setNotes] = useState<SavedNote[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [offlineCopy, setOfflineCopy] = useState(false);
  const { conversations } = useConversations();

  useEffect(() => {
    let cancelled = false;
    api
      .notes()
      .then((items) => {
        if (cancelled) return;
        setNotes(items);
        setOfflineCopy(false);
        writeLibraryCache('notes', items);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        const cached = readLibraryCache<SavedNote[]>('notes');
        if (cached) {
          setNotes(cached);
          setOfflineCopy(true);
        } else {
          setError(caught instanceof Error ? caught.message : 'Could not load notes.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function removeNote(noteId: string) {
    setBusyId(noteId);
    setError(null);
    try {
      await api.deleteNote(noteId);
      setNotes((previous) => previous?.filter((note) => note.id !== noteId) ?? []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not delete the note.');
    } finally {
      setBusyId(null);
    }
  }

  function sourceLink(note: SavedNote) {
    if (!note.conversation_id) return null;
    const conversation = conversations.find((item) => item.id === note.conversation_id);
    if (conversation) {
      const target = conversationWorkspace(conversation);
      return { to: target.to, label: 'Source conversation' };
    }
    return { to: '/library?tab=chats', label: 'Source conversation' };
  }

  return (
    <section className="library-notes" aria-label="Saved notes">
      {offlineCopy && (
        <p className="library-offline-note" role="status">
          Offline copy: showing notes saved on this device.
        </p>
      )}
      <div className="library-group-head">
        <span className="eyebrow">Saved notes</span>
        <span className="note-meta">{notes?.length ?? 0}</span>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!notes ? (
        <Spinner label="Loading notes…" />
      ) : notes.length === 0 ? (
        <div className="library-empty library-empty-inline">
          <p className="field-hint">
            No saved notes yet. Use <strong>Save as note</strong> on an answer in Ask, then approve
            the action.
          </p>
        </div>
      ) : (
        <ul className="library-note-list">
          {notes.map((note) => {
            const source = sourceLink(note);
            return (
              <li key={note.id} className="library-note-card">
                <span className="library-note-pin" aria-hidden="true">
                  <Icon name="book" size={16} />
                </span>
                <div>
                  <p>{note.content}</p>
                  <span className="note-meta">{formatTime(note.created_at)}</span>
                  {source && (
                    <Link className="text-button" to={source.to}>
                      {source.label}
                    </Link>
                  )}
                </div>
                <Button size="sm" variant="ghost" disabled={busyId === note.id} onClick={() => void removeNote(note.id)}>
                  Delete
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function AnswersPanel() {
  const { conversations } = useConversations();
  const { personas } = usePersonas();
  const threads = conversations
    .filter((conversation) => conversation.mode === 'assistant')
    .slice()
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const personaName = (id: string) => personas.find((persona) => persona.id === id)?.name ?? 'Persona';

  return (
    <div className="library-answers">
      <section aria-label="Ask threads">
        <div className="library-group-head">
          <span className="eyebrow">Ask threads</span>
          <span className="note-meta">{threads.length}</span>
        </div>
        {threads.length === 0 ? (
          <LibraryEmpty
            title="No Ask threads yet"
            description="Ask a question about your documents and the thread will appear here."
            action={{ to: '/ask', label: 'Go to Ask' }}
          />
        ) : (
          <ul className="library-thread-list">
            {threads.map((thread) => {
              const general = isGeneralThread(thread.id);
              const persona = personas.find((item) => item.id === thread.persona_id);
              const grounded = !general && Boolean(persona?.knowledge_enabled);
              return (
                <li key={thread.id} className="library-thread-card">
                  <div>
                    <strong>{thread.title || 'Untitled thread'}</strong>
                    <span className="note-meta">
                      {personaName(thread.persona_id)} · {formatTime(thread.updated_at)}
                    </span>
                    {grounded && <span className="library-grounded">Grounded in documents</span>}
                    {general && (
                      <span className="library-grounded is-general">{GENERAL_THREAD_LABEL}</span>
                    )}
                  </div>
                  <Link className="text-button" to={`/ask/t/${thread.id}`}>
                    Open thread
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <NotesSection />
    </div>
  );
}

function SharesPanel() {
  const { showToast } = useToast();
  const { conversations } = useConversations();
  const [shares, setShares] = useState<ShareLink[] | null>(null);
  const [jobs, setJobs] = useState<RenderJob[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [targetKey, setTargetKey] = useState('');
  const [dialog, setDialog] = useState<{ type: 'conversation' | 'render'; id: string; label: string } | null>(
    null,
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setShares(await api.shares());
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load share links.');
    }
  }, []);

  useEffect(() => {
    void refresh();
    api
      .presenterJobs()
      .then(setJobs)
      .catch(() => undefined);
  }, [refresh]);

  const options = useMemo(() => {
    const items = [
      ...conversations.map((conversation) => ({
        key: `conversation:${conversation.id}`,
        type: 'conversation' as const,
        id: conversation.id,
        label: `Conversation · ${conversation.title}`,
      })),
      ...jobs.map((job) => ({
        key: `render:${job.id}`,
        type: 'render' as const,
        id: job.id,
        label: `Clip · ${job.title}`,
      })),
    ];
    return items;
  }, [conversations, jobs]);

  useEffect(() => {
    if (!targetKey && options.length > 0) setTargetKey(options[0].key);
  }, [options, targetKey]);

  async function revoke(shareId: string) {
    setBusyId(shareId);
    setError(null);
    try {
      await api.revokeShare(shareId);
      setShares((previous) => previous?.map((item) => (item.id === shareId ? { ...item, revoked: true } : item)) ?? []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not revoke the link.');
    } finally {
      setBusyId(null);
    }
  }

  const active = (shares ?? []).filter((share) => !share.revoked);
  const selected = options.find((option) => option.key === targetKey) ?? null;

  return (
    <div className="library-shares">
      <section className="library-share-create" aria-label="Create a share link">
        <span className="field-label">Create a share link</span>
        {options.length === 0 ? (
          <p className="field-hint">Create a conversation or clip first, then share it here.</p>
        ) : (
          <div className="library-share-form">
            <label className="field">
              <span className="field-label">What to share</span>
              <select value={targetKey} onChange={(event) => setTargetKey(event.target.value)}>
                {options.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <Button
              disabled={!selected}
              onClick={() => {
                if (!selected) return;
                setDialog({
                  type: selected.type,
                  id: selected.id,
                  label: selected.label,
                });
              }}
            >
              Create share link
            </Button>
          </div>
        )}
      </section>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="library-group-head">
        <span className="eyebrow">Active shares</span>
        <span className="note-meta">{active.length}</span>
      </div>
      {!shares ? (
        <Spinner label="Loading share links…" />
      ) : active.length === 0 ? (
        <div className="library-empty library-empty-inline">
          <p className="field-hint">No active share links. Create one above — you can revoke it anytime.</p>
        </div>
      ) : (
        <ul className="library-share-list">
          {active.map((share) => {
            const url = absoluteUrl(share.url || `/share/${share.token}`);
            return (
              <li key={share.id} className="library-share-card">
                <div>
                  <strong>{share.label || `${share.resource_type} · ${share.resource_id}`}</strong>
                  <span className="note-meta">
                    {share.resource_type} · {share.views} view{share.views === 1 ? '' : 's'}
                    {share.expires_at ? ` · expires ${formatTime(share.expires_at)}` : ''}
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
                    Open public page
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
      {dialog && (
        <ShareDialog
          resourceType={dialog.type}
          resourceId={dialog.id}
          label={dialog.label}
          onClose={() => {
            setDialog(null);
            void refresh();
          }}
        />
      )}
    </div>
  );
}

function RemindersPanel() {
  const { conversations } = useConversations();
  const [tasks, setTasks] = useState<BackgroundTask[] | null>(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [offlineCopy, setOfflineCopy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .tasks()
      .then((items) => {
        if (cancelled) return;
        setTasks(items);
        setOfflineCopy(false);
        writeLibraryCache('tasks', items);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        const cached = readLibraryCache<BackgroundTask[]>('tasks');
        if (cached) {
          setTasks(cached);
          setOfflineCopy(true);
        } else {
          setError(caught instanceof Error ? caught.message : 'Could not load reminders.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || !due || creating) return;
    setCreating(true);
    setError(null);
    try {
      const created = await api.createTask({ title: title.trim(), due_at: new Date(due).toISOString() });
      setTasks((previous) => [created, ...(previous ?? [])]);
      setTitle('');
      setDue('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create the reminder.');
    } finally {
      setCreating(false);
    }
  }

  async function acknowledge(taskId: string) {
    setBusyId(taskId);
    setError(null);
    try {
      const updated = await api.acknowledgeTask(taskId);
      setTasks((previous) => previous?.map((item) => (item.id === taskId ? updated : item)) ?? []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not acknowledge the reminder.');
    } finally {
      setBusyId(null);
    }
  }

  async function cancel(taskId: string) {
    setBusyId(taskId);
    setError(null);
    try {
      await api.cancelTask(taskId);
      setTasks((previous) => previous?.filter((item) => item.id !== taskId) ?? []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not cancel the reminder.');
    } finally {
      setBusyId(null);
    }
  }

  const visible = (tasks ?? []).filter((task) => statusFilter === 'all' || task.status === statusFilter);

  return (
    <div className="library-reminders">
      {offlineCopy && (
        <p className="library-offline-note" role="status">
          Offline copy: showing reminders saved on this device.
        </p>
      )}
      <form className="library-reminder-form" onSubmit={(event) => void create(event)}>
        <label className="field">
          <span className="field-label">Reminder title</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={120}
            placeholder="e.g. Follow up with the course group"
          />
        </label>
        <label className="field">
          <span className="field-label">Due</span>
          <input type="datetime-local" value={due} onChange={(event) => setDue(event.target.value)} />
        </label>
        <Button type="submit" disabled={creating || !title.trim() || !due}>
          {creating ? 'Saving…' : 'Create reminder'}
        </Button>
      </form>
      <div className="library-filter-row">
        <label className="field library-filter">
          <span className="field-label">Status filter</span>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="all">All</option>
            <option value="scheduled">Scheduled</option>
            <option value="done">Done</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </label>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!tasks ? (
        <Spinner label="Loading reminders…" />
      ) : visible.length === 0 ? (
        <div className="library-empty library-empty-inline">
          <p className="field-hint">No reminders in this view. Create one above when something needs a nudge.</p>
        </div>
      ) : (
        <ul className="library-reminder-list">
          {visible.map((task) => (
            <li key={task.id} className={`library-reminder-card status-${task.status}`}>
              <span className="library-reminder-dot" aria-hidden="true" />
              <div>
                <strong>{task.title}</strong>
                <span className="note-meta">
                  {formatDueDate(task.due_at)} · {task.status}
                  {task.acknowledged ? ' · acknowledged' : ''}
                </span>
                {task.conversation_id && (() => {
                  const conversation = conversations.find((item) => item.id === task.conversation_id);
                  const target = conversation ? conversationWorkspace(conversation) : null;
                  return (
                    <Link
                      className="text-button"
                      to={target ? target.to : '/library?tab=chats'}
                    >
                      Source conversation
                    </Link>
                  );
                })()}
              </div>
              <div className="library-row-actions">
                {task.status === 'scheduled' && (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busyId === task.id}
                      onClick={() => void acknowledge(task.id)}
                    >
                      Acknowledge
                    </Button>
                    <Button size="sm" variant="ghost" disabled={busyId === task.id} onClick={() => void cancel(task.id)}>
                      Cancel reminder
                    </Button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ReceiptsPanel() {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState<'archive' | 'report' | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .audit(50)
      .then((items) => {
        if (!cancelled) setEntries(items);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : 'Could not load receipts.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function download(kind: 'archive' | 'report') {
    if (exportBusy) return;
    setExportBusy(kind);
    setError(null);
    try {
      const { blob, filename } =
        kind === 'archive' ? await api.exportDataArchive() : await api.deletionReport();
      downloadBlob(blob, filename);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not prepare the download.');
    } finally {
      setExportBusy(null);
    }
  }

  return (
    <div className="library-receipts">
      <section className="library-receipt-actions" aria-label="Data archive and deletion report">
        <div>
          <span className="field-label">Your data receipts</span>
          <p className="field-hint">
            Recent events from the local audit log and downloads for your data archive or deletion
            report.
          </p>
        </div>
        <div className="library-row-actions">
          <Link className="text-button" to="/settings/security-audit">
            Settings → Security &amp; audit
          </Link>
          <Button
            size="sm"
            variant="secondary"
            disabled={exportBusy !== null}
            onClick={() => void download('report')}
          >
            {exportBusy === 'report' ? 'Preparing report…' : 'Deletion report'}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={exportBusy !== null}
            onClick={() => void download('archive')}
          >
            {exportBusy === 'archive' ? 'Preparing archive…' : 'Download data archive'}
          </Button>
        </div>
      </section>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!entries ? (
        <Spinner label="Loading receipts…" />
      ) : entries.length === 0 ? (
        <div className="library-empty library-empty-inline">
          <p className="field-hint">No audit entries yet. Actions you approve will be recorded here.</p>
        </div>
      ) : (
        <ul className="library-receipt-list">
          {entries.map((entry, index) => (
            <li key={`${entry.ts}-${index}`} className="library-receipt-card">
              <div>
                <strong>{auditEventLabel(entry.event)}</strong>
                <span className="note-meta">{formatTime(entry.ts)}</span>
                <p className="field-hint">{auditSummary(entry)}</p>
              </div>
              <span className="library-chip library-chip-muted">{entry.event}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function LibraryView() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const tab: LibraryTabId = normalizeLibraryTab(searchParams.get('tab'));
  const { activePersona } = usePersonas();

  const panels: Record<LibraryTabId, React.ReactNode> = {
    clips: <ClipsPanel />,
    chats: <ChatsPanel />,
    answers: <AnswersPanel />,
    notes: <NotesSection />,
    shares: <SharesPanel />,
    reminders: <RemindersPanel />,
    receipts: <ReceiptsPanel />,
  };

  return (
    <div className="library-view library-stage-view">
      <header className="library-hero">
        <div className="library-hero-copy">
          <p className="stage-kicker">
            <span className="stage-kicker-dot" aria-hidden="true" />
            Library
            <span className="stage-kicker-muted">everything you have made</span>
          </p>
          <h1>
            The <em>archive.</em>
          </h1>
          <p className="library-hero-sub">
            Clips, chats, answers, notes, share links, reminders and receipts — gathered in one
            private room.
          </p>
        </div>
        {activePersona && (
          <div className="library-hero-stage">
            <StagePresence
              name={activePersona.name}
              roleLabel={personaRoleLabel(activePersona)}
              mode={activePersona.mode}
              photoUrl={activePersona.photo_url}
              size="panel"
              kicker="Studio archive"
            />
          </div>
        )}
      </header>

      <div className="library-tabs-bar">
        <Tabs
          label="Library sections"
          items={LIBRARY_TABS.map((item) => ({ id: item.id, label: item.label }))}
          activeId={tab}
          onChange={(id) => setSearchParams({ tab: id })}
        />
      </div>

      <section
        className="library-panel"
        key={tab}
        role="tabpanel"
        id={`panel-${tab}`}
        aria-labelledby={`tab-${tab}`}
      >
        {panels[tab]}
      </section>

      <footer className="library-footer">
        <span>Every clip, chat, answer and note in one archive.</span>
        <button type="button" className="text-button" onClick={() => navigate('/')}>
          Back to Home
        </button>
      </footer>
    </div>
  );
}
