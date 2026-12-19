import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api';
import { formatTime } from '../../format';
import { Button } from '../../ui/primitives';
import type { Memory, MemoryCandidate } from '../../types';

export function MemoryPanel({ personaId, personaName }: { personaId: string; personaName: string }) {
  const [memories, setMemories] = useState<Memory[]>([]);
  const [candidates, setCandidates] = useState<MemoryCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newMemory, setNewMemory] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [editingCandidateId, setEditingCandidateId] = useState<string | null>(null);
  const [editingCandidateText, setEditingCandidateText] = useState('');
  const [confirmForgetAll, setConfirmForgetAll] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [items, proposals] = await Promise.all([
        api.memories(personaId),
        api.memoryCandidates(personaId).catch(() => []),
      ]);
      setMemories(items);
      setCandidates(proposals);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load memories.');
    } finally {
      setLoading(false);
    }
  }, [personaId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="persona-memory">
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {candidates.length > 0 && (
        <section aria-label="Waiting for your OK">
          <h3>Waiting for your OK</h3>
          {candidates.map((candidate) => (
            <article key={candidate.id} className="memory-card">
              {editingCandidateId === candidate.id ? (
                <textarea
                  value={editingCandidateText}
                  onChange={(event) => setEditingCandidateText(event.target.value)}
                  aria-label="Edit proposed memory"
                />
              ) : (
                <p>{candidate.content}</p>
              )}
              {candidate.source_quote && <blockquote>“{candidate.source_quote}”</blockquote>}
              <div className="memory-actions">
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const content =
                        editingCandidateId === candidate.id ? editingCandidateText.trim() : undefined;
                      const created = await api.acceptMemoryCandidate(
                        personaId,
                        candidate.id,
                        content,
                      );
                      setMemories((previous) => [...previous, created]);
                      setCandidates((previous) => previous.filter((item) => item.id !== candidate.id));
                      setEditingCandidateId(null);
                    })
                  }
                >
                  {editingCandidateId === candidate.id ? 'Accept edited' : 'Accept'}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    setEditingCandidateId(candidate.id);
                    setEditingCandidateText(candidate.content);
                  }}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await api.dismissMemoryCandidate(personaId, candidate.id);
                      setCandidates((previous) => previous.filter((item) => item.id !== candidate.id));
                    })
                  }
                >
                  Dismiss
                </Button>
              </div>
            </article>
          ))}
        </section>
      )}

      <section aria-label={`Things ${personaName} remembers`}>
        <h3>Things {personaName} remembers</h3>
        {loading ? (
          <p className="field-hint">Loading memories…</p>
        ) : memories.length === 0 ? (
          <p className="field-hint">
            {personaName} hasn’t saved anything yet. When something seems worth remembering,{' '}
            {personaName} will ask you first.
          </p>
        ) : (
          <ul className="memory-list">
            {memories.map((memory) => (
              <li key={memory.id} className="memory-card">
                {editingId === memory.id ? (
                  <textarea
                    value={editingText}
                    onChange={(event) => setEditingText(event.target.value)}
                    aria-label="Edit memory"
                  />
                ) : (
                  <p>{memory.content}</p>
                )}
                <span className="note-meta">
                  {memory.source_quote ? `“${memory.source_quote}” · ` : ''}
                  {formatTime(memory.created_at)}
                </span>
                <div className="memory-actions">
                  {editingId === memory.id ? (
                    <>
                      <Button
                        size="sm"
                        disabled={busy || !editingText.trim()}
                        onClick={() =>
                          void run(async () => {
                            const updated = await api.updateMemory(
                              personaId,
                              memory.id,
                              editingText.trim(),
                            );
                            setMemories((previous) =>
                              previous.map((item) => (item.id === memory.id ? updated : item)),
                            );
                            setEditingId(null);
                          })
                        }
                      >
                        Save
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                        Cancel
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setEditingId(memory.id);
                          setEditingText(memory.content);
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            await api.deleteMemory(personaId, memory.id);
                            setMemories((previous) =>
                              previous.filter((item) => item.id !== memory.id),
                            );
                          })
                        }
                      >
                        Forget
                      </Button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form
        className="memory-add"
        onSubmit={(event) => {
          event.preventDefault();
          if (!newMemory.trim()) return;
          void run(async () => {
            const created = await api.addMemory(personaId, newMemory.trim());
            setMemories((previous) => [...previous, created]);
            setNewMemory('');
          });
        }}
      >
        <label className="ui-field-label" htmlFor="new-memory">
          Add something {personaName} should know
        </label>
        <div className="memory-add-row">
          <input
            id="new-memory"
            value={newMemory}
            onChange={(event) => setNewMemory(event.target.value)}
            maxLength={500}
            placeholder="e.g. I prefer concise feedback"
          />
          <Button type="submit" size="sm" disabled={busy || !newMemory.trim()}>
            Add note
          </Button>
        </div>
      </form>

      {memories.length > 0 && (
        <div>
          {!confirmForgetAll ? (
            <Button size="sm" variant="ghost" onClick={() => setConfirmForgetAll(true)}>
              Forget all
            </Button>
          ) : (
            <div className="confirm-row">
              <span>Forget all {memories.length} memories?</span>
              <Button
                size="sm"
                variant="danger"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await api.clearMemories(personaId);
                    setMemories([]);
                    setConfirmForgetAll(false);
                  })
                }
              >
                Confirm forget all
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmForgetAll(false)}>
                Cancel
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
