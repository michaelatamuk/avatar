import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api';
import { formatTime } from '../../format';
import { JobCapabilityNotice } from '../../shell/JobCapabilityNotice';
import { PersonaPicker } from '../../shell/PersonaPicker';
import { personaRoleLabel } from '../../shell/personaRole';
import { StagePresence } from '../../shell/StagePresence';
import { useCapabilities } from '../../state/CapabilitiesProvider';
import { useConversations } from '../../state/ConversationsProvider';
import { usePersonas } from '../../state/PersonasProvider';
import { useVoice } from '../../state/VoiceProvider';
import type { Conversation, KnowledgeDocument, Message } from '../../types';
import { Icon } from '../../ui/Icon';
import { Button, Spinner } from '../../ui/primitives';
import { Sheet, useIsMobile } from '../../ui/Sheet';
import { useToast } from '../../ui/Toast';
import { GENERAL_THREAD_LABEL, isGeneralThread, markGeneralThread } from './askMarkers';
import { parseGroundedAnswer, parseStructuredAnswer, type CitationSource } from './citations';
import { SourcePanel } from './SourcePanel';

interface AskDocumentsRailProps {
  personaName: string;
  documents: KnowledgeDocument[];
  knowledgeEnabled: boolean;
  statusText: string;
  loading: boolean;
  busy: boolean;
  error: string | null;
  onUpload: (files: FileList | File[]) => void;
  onDelete: (documentId: string) => void;
  onToggleKnowledge: (enabled: boolean) => void;
}

function AskDocumentsRail({
  personaName,
  documents,
  knowledgeEnabled,
  statusText,
  loading,
  busy,
  error,
  onUpload,
  onDelete,
  onToggleKnowledge,
}: AskDocumentsRailProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="ask-docs-panel">
      <div className="ask-docs-head">
        <p className="eyebrow">Knowledge</p>
        <h2>Your documents</h2>
        <p className="field-hint">
          Upload reference files. They are indexed in your studio and used only when turned
          on. {statusText}
        </p>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <label className="checkbox-inline ask-knowledge-toggle">
        <input
          type="checkbox"
          checked={knowledgeEnabled}
          onChange={(event) => onToggleKnowledge(event.target.checked)}
        />
        <span>
          Use these documents when {personaName} answers
        </span>
      </label>
      <div
        className="ask-dropzone"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          if (event.dataTransfer.files.length > 0) onUpload(event.dataTransfer.files);
        }}
      >
        <span className="ask-dropzone-icon" aria-hidden="true">
          <Icon name="book" size={24} />
        </span>
        <p>Drop PDFs, notes or slides here</p>
        <span className="note-meta">TXT, Markdown, PDF or PPTX</span>
        <input
          ref={inputRef}
          id="ask-document-input"
          type="file"
          multiple
          accept=".txt,.md,.markdown,.pdf,.pptx,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation"
          className="sr-only"
          aria-label="Add documents"
          onChange={(event) => {
            if (event.target.files?.length) onUpload(event.target.files);
            event.target.value = '';
          }}
        />
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          {busy ? 'Indexing…' : 'Choose files'}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => {
            const sample = new File(
              [
                'Course outline\n\nLesson 1: Mixing clean colours and preparing the paper.\nLesson 2: Painting soft skies with wet-on-wet washes.\nLesson 3: Finishing your first landscape and framing it.',
              ],
              'sample-course-notes.txt',
              { type: 'text/plain' },
            );
            onUpload([sample]);
          }}
        >
          Add sample document
        </Button>
      </div>
      {loading ? (
        <Spinner label="Loading documents…" />
      ) : documents.length === 0 ? (
        <div className="ask-docs-empty">
          <p className="field-hint">
            No documents yet. Add course notes, PDFs or slides and {personaName} will answer from
            them with sources.
          </p>
          <p className="note-meta">
            Until then, you can still <strong>Ask without documents</strong> for general knowledge
            answers.
          </p>
        </div>
      ) : (
        <ul className="ask-doc-list">
          {documents.map((document) => (
            <li key={document.id} className="ask-doc-item">
              <span className="ask-doc-sigil" aria-hidden="true">
                <Icon name="folder" size={16} />
              </span>
              <div>
                <strong>{document.title || document.filename}</strong>
                <span className="note-meta">
                  Ready · {document.chunk_count} passage{document.chunk_count === 1 ? '' : 's'}
                </span>
              </div>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => onDelete(document.id)}>
                Delete
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface GroundedMessageProps {
  message: Message;
  documents: KnowledgeDocument[];
  personaName: string;
  isLatestAssistant: boolean;
  generalThread: boolean;
  reading: boolean;
  onReadAloud: (message: Message) => void;
  onSaveAsNote: (message: Message) => void;
  onTurnIntoClip: (message: Message) => void;
  onOpenSource: (source: CitationSource) => void;
  onAddDocument: () => void;
  onAskGeneral: () => void;
}

function GroundedMessage({
  message,
  documents,
  personaName,
  isLatestAssistant,
  generalThread,
  reading,
  onReadAloud,
  onSaveAsNote,
  onTurnIntoClip,
  onOpenSource,
  onAddDocument,
  onAskGeneral,
}: GroundedMessageProps) {
  const structured = Array.isArray(message.sources) && message.sources.length > 0;
  const parsed = useMemo(
    () =>
      structured
        ? parseStructuredAnswer(message.content, message.sources ?? [])
        : parseGroundedAnswer(message.content, documents),
    [message.content, message.sources, structured, documents],
  );
  const empty = message.content.trim().length === 0;
  const grounding = message.grounding ?? (generalThread && !parsed.hasMarkers ? 'general' : null);
  const isGeneral = message.role === 'assistant' && grounding === 'general';
  const noCoverage = message.role === 'assistant' && grounding === 'none';
  return (
    <article className={`message message-${message.role} ask-message`}>
      <div className="message-meta">
        <span>{message.role === 'assistant' ? personaName : 'You'}</span>
        {isGeneral && <span className="ask-general-badge">Answered from general knowledge</span>}
      </div>
      {empty && message.role === 'assistant' ? (
        <p className="ask-no-answer">
          The model did not return an answer. Try rephrasing, or add the source document to this
          persona&apos;s Knowledge.
        </p>
      ) : (
        <p className="message-content">
          {parsed.segments.map((segment, index) =>
            segment.type === 'text' ? (
              <span key={index}>{segment.text}</span>
            ) : (
              <button
                key={index}
                type="button"
                className={`ask-cite-chip ${segment.source.missing ? 'is-missing' : ''}`.trim()}
                onClick={() => onOpenSource(segment.source)}
                aria-label={`Open source ${segment.index}: ${segment.source.label}`}
                title={
                  segment.source.document
                    ? segment.source.detail
                      ? `${segment.source.label} - open passage`
                      : segment.source.label
                    : `${segment.source.label} - no matching document`
                }
              >
                [{segment.index}]
              </button>
            ),
          )}
        </p>
      )}
      {noCoverage && (
        <div className="ask-no-coverage" role="note">
          <strong>Your documents don&apos;t cover that.</strong>
          <p>
            Nothing in your indexed files matched this question. Add a document that covers it, or
            ask {personaName} to answer from general knowledge instead.
          </p>
          <div className="persona-action-row">
            <Button size="sm" variant="secondary" onClick={onAddDocument}>
              Add a document
            </Button>
            <Button size="sm" onClick={onAskGeneral} disabled={reading}>
              Ask using general knowledge
            </Button>
          </div>
        </div>
      )}
      {parsed.sources.length > 0 && (
        <section className="ask-sources" aria-label={`Sources (${parsed.sources.length})`}>
          <span className="field-label">Sources ({parsed.sources.length})</span>
          <ol>
            {parsed.sources.map((source) => (
              <li key={source.index} className={source.missing ? 'is-missing' : undefined}>
                <span className="ask-source-index">[{source.index}]</span>
                <button
                  type="button"
                  className="ask-source-open"
                  onClick={() => onOpenSource(source)}
                  disabled={source.missing}
                >
                  {source.label}
                </button>
                {source.detail?.filename && source.detail.filename !== source.label && (
                  <span className="note-meta">{source.detail.filename}</span>
                )}
              </li>
            ))}
          </ol>
          {parsed.provisional ? (
            <p className="note-meta">
              Parsed from answer markers - provisional until checked against the linked documents.
            </p>
          ) : (
            <p className="note-meta">Matched passages from your documents. Open a source to read it.</p>
          )}
        </section>
      )}
      {message.role === 'assistant' && isLatestAssistant && !empty && (
        <div className="ask-answer-actions">
          <Button size="sm" variant="secondary" onClick={() => onReadAloud(message)} disabled={reading}>
            {reading ? 'Reading...' : 'Read aloud'}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onSaveAsNote(message)}>
            Save as note
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onTurnIntoClip(message)}>
            Turn into clip script
          </Button>
        </div>
      )}
    </article>
  );
}

export function AskView() {
  const { threadId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const onboarding = searchParams.get('onboarding');
  const { showToast } = useToast();
  const isMobile = useIsMobile();
  const { personas, activePersonaId, updatePersona, selectPersona } = usePersonas();
  const { voiceReady, voiceStatus } = useCapabilities();
  const { voices, defaultVoiceId, synthesize } = useVoice();
  const {
    conversations,
    messages,
    activeConversationId,
    openConversation,
    startConversation,
    sendMessage,
    busy,
    pendingAction,
    resolveApproval,
    error: conversationError,
  } = useConversations();

  const defaultPersona =
    personas.find((persona) => persona.mode === 'assistant') ??
    personas.find((persona) => persona.id === activePersonaId) ??
    personas[0] ??
    null;
  const [personaId, setPersonaId] = useState(defaultPersona?.id ?? '');
  useEffect(() => {
    if (personaId && personas.some((persona) => persona.id === personaId)) return;
    if (defaultPersona) setPersonaId(defaultPersona.id);
  }, [defaultPersona, personaId, personas]);
  const persona = personas.find((item) => item.id === personaId) ?? defaultPersona;

  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [statusText, setStatusText] = useState('Keyword search');
  const [docsLoading, setDocsLoading] = useState(true);
  const [docsBusy, setDocsBusy] = useState(false);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [docsSheetOpen, setDocsSheetOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [readingId, setReadingId] = useState<string | null>(null);
  const [selectedSource, setSelectedSource] = useState<CitationSource | null>(null);
  useEffect(() => {
    if (onboarding !== 'ask') return;
    setDraft('What does the course cover?');
    if (isMobile) setDocsSheetOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onboarding]);

  const threads = useMemo(
    () =>
      conversations
        .filter((conversation) => conversation.mode === 'assistant')
        .slice()
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    [conversations],
  );
  const currentThread: Conversation | null = threadId
    ? conversations.find((item) => item.id === threadId) ??
      (activeConversationId === threadId
        ? {
            id: threadId,
            persona_id: persona?.id ?? '',
            title: 'Ask thread',
            mode: 'assistant',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }
        : null)
    : null;
  const generalThread = isGeneralThread(threadId ?? activeConversationId);
  const lastAssistantId = useMemo(
    () => [...messages].reverse().find((message) => message.role === 'assistant')?.id ?? null,
    [messages],
  );

  useEffect(() => {
    const personaForDocs = currentThread?.persona_id ?? persona?.id;
    if (!personaForDocs) return undefined;
    let cancelled = false;
    setDocsLoading(true);
    setDocsError(null);
    Promise.all([
      api.knowledgeDocuments(personaForDocs).catch((caught: unknown) => {
        if (!cancelled) setDocsError(caught instanceof Error ? caught.message : 'Could not load documents.');
        return [] as KnowledgeDocument[];
      }),
      api.knowledgeStatus().catch(() => null),
    ]).then(([items, status]) => {
      if (cancelled) return;
      setDocuments(items);
      setStatusText(status?.configured ? 'Local semantic search · on' : 'Keyword search');
      setDocsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [currentThread?.persona_id, persona?.id]);

  useEffect(() => {
    if (!threadId) return;
    const loaded = conversations.find((item) => item.id === threadId);
    if (loaded && loaded.persona_id) {
      const threadPersona = personas.find((item) => item.id === loaded.persona_id);
      if (threadPersona && threadPersona.id !== personaId) setPersonaId(threadPersona.id);
    }
    if (activeConversationId !== threadId) {
      void openConversation(threadId).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId]);

  async function refreshDocuments() {
    const target = currentThread?.persona_id ?? persona?.id;
    if (!target) return;
    try {
      setDocuments(await api.knowledgeDocuments(target));
    } catch (caught) {
      setDocsError(caught instanceof Error ? caught.message : 'Could not refresh documents.');
    }
  }

  async function uploadDocuments(files: FileList | File[]) {
    const target = currentThread?.persona_id ?? persona?.id;
    if (!target || docsBusy) return;
    setDocsBusy(true);
    setDocsError(null);
    try {
      for (const file of Array.from(files)) {
        await api.uploadKnowledgeDocument(target, file);
      }
      await refreshDocuments();
      showToast('Documents indexed', 'success');
    } catch (caught) {
      setDocsError(caught instanceof Error ? caught.message : 'Could not add the documents.');
    } finally {
      setDocsBusy(false);
    }
  }

  async function deleteDocument(documentId: string) {
    const target = currentThread?.persona_id ?? persona?.id;
    if (!target || docsBusy) return;
    setDocsBusy(true);
    setDocsError(null);
    try {
      await api.deleteKnowledgeDocument(target, documentId);
      setDocuments((previous) => previous.filter((item) => item.id !== documentId));
    } catch (caught) {
      setDocsError(caught instanceof Error ? caught.message : 'Could not delete the document.');
    } finally {
      setDocsBusy(false);
    }
  }

  async function toggleKnowledge(enabled: boolean) {
    if (!persona) return;
    setDocsError(null);
    try {
      await updatePersona(persona.id, { knowledge_enabled: enabled });
    } catch (caught) {
      setDocsError(caught instanceof Error ? caught.message : 'Could not update the knowledge setting.');
    }
  }

  async function startThread(general = false) {
    if (!persona) return;
    setError(null);
    try {
      const created = await startConversation(persona.id);
      if (general) markGeneralThread(created.id);
      navigate(`/ask/t/${created.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not start a thread.');
    }
  }

  async function submit(textOverride?: string, forceGeneral = false) {
    const text = (textOverride ?? draft).trim();
    if (!text || busy) return;
    if (!persona) return;
    setError(null);
    let target = threadId ?? activeConversationId;
    const useGeneral = forceGeneral || generalThread;
    try {
      if (!target) {
        const created = await startConversation(persona.id);
        target = created.id;
      }
      if (textOverride === undefined) setDraft('');
      const response = await sendMessage(target, text, false, 'ask', useGeneral);
      if (!threadId) navigate(`/ask/t/${response.conversation.id}`);
    } catch (caught) {
      if (textOverride === undefined) setDraft(text);
      setError(caught instanceof Error ? caught.message : 'Could not send the question.');
    }
  }

  function askGeneralFromNoCoverage() {
    const lastUser = [...messages].reverse().find((message) => message.role === 'user');
    if (lastUser) void submit(lastUser.content, true);
  }

  async function readAloud(message: Message) {
    if (!persona) return;
    if (!voiceReady) {
      setError('Add the voice helper to hear answers aloud. You can still read the text.');
      return;
    }
    setReadingId(message.id);
    setError(null);
    try {
      const blob = await synthesize(
        message.content,
        persona.language && persona.language !== 'auto' ? persona.language : 'en',
        persona.id,
        persona.voice_ready ? 'custom' : persona.voice_id || voices[0]?.id || defaultVoiceId,
      );
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      const done = () => {
        URL.revokeObjectURL(url);
        setReadingId(null);
      };
      audio.onended = done;
      audio.onerror = done;
      await audio.play().catch(done);
    } catch (caught) {
      setReadingId(null);
      setError(caught instanceof Error ? caught.message : 'Could not read the answer aloud.');
    }
  }

  async function saveAsNote(message: Message) {
    if (!message.content.trim()) return;
    setError(null);
    try {
      const conversationId = threadId ?? activeConversationId ?? undefined;
      await api.createNote(message.content.trim(), conversationId, message.id);
      showToast('Saved to Library · Notes', 'success');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the answer as a note.');
    }
  }

  function turnIntoClip(message: Message) {
    try {
      window.localStorage.setItem('avatar.presentScriptDraft.v1', message.content);
    } catch {
      // storage unavailable; route state still carries the script
    }
    navigate('/present/new', { state: { script: message.content } });
  }

  const activeError = error || conversationError || docsError;

  const documentsRail = persona ? (
    <AskDocumentsRail
      personaName={persona.name}
      documents={documents}
      knowledgeEnabled={Boolean(persona.knowledge_enabled)}
      statusText={statusText}
      loading={docsLoading}
      busy={docsBusy}
      error={docsError}
      onUpload={(files) => void uploadDocuments(files)}
      onDelete={(documentId) => void deleteDocument(documentId)}
      onToggleKnowledge={(enabled) => void toggleKnowledge(enabled)}
    />
  ) : null;

  return (
    <div className="ask-view ask-stage-view">
      <header className="ask-hero">
        <div className="ask-hero-copy">
          <p className="stage-kicker">
            <span className="stage-kicker-dot" aria-hidden="true" />
            Ask
            <span className="stage-kicker-muted">the reading room</span>
          </p>
          <h1>Ask your own documents.</h1>
          <p className="ask-hero-sub">
            Grounded answers from files you add, with sources you can check. Ask about notes,
            slides or PDFs and see exactly where each answer came from.
          </p>
        </div>
        {persona && (
          <div className="ask-hero-stage">
            <StagePresence
              name={persona.name}
              roleLabel={personaRoleLabel(persona)}
              mode={persona.mode}
              photoUrl={persona.photo_url}
              size="panel"
              kicker="Your document guide"
            />
          </div>
        )}
      </header>

      <JobCapabilityNotice persona={persona} job="ask" />
      <div className="ask-toolbar">
        <PersonaPicker
          personas={personas}
          activePersonaId={persona?.id ?? ''}
          onSelect={(id) => {
            setPersonaId(id);
            selectPersona(id);
          }}
        />
        <div className="ask-toolbar-actions">
          <Button variant="secondary" size="sm" onClick={() => void startThread(false)} disabled={!persona || busy}>
            New thread
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void startThread(true)} disabled={!persona || busy}>
            Ask without documents
          </Button>
          {isMobile && (
            <Button variant="secondary" size="sm" onClick={() => setDocsSheetOpen(true)}>
              Documents ({documents.length})
            </Button>
          )}
        </div>
      </div>

      <div className="ask-grid">
        <aside className="ask-threads-rail" aria-label="Ask threads">
          <div className="ask-rail-head">
            <span className="field-label">Threads</span>
            <span className="note-meta">{threads.length}</span>
          </div>
          {threads.length === 0 ? (
            <p className="field-hint">
              No threads yet. Start one and ask a question about your documents.
            </p>
          ) : (
            <ul>
              {threads.map((thread) => (
                <li key={thread.id}>
                  <button
                    type="button"
                    className={`ask-thread-button ${thread.id === threadId ? 'is-active' : ''}`.trim()}
                    aria-current={thread.id === threadId ? 'true' : undefined}
                    onClick={() => navigate(`/ask/t/${thread.id}`)}
                  >
                    <span className="ask-thread-title">{thread.title || 'Untitled thread'}</span>
                    <span className="note-meta">{formatTime(thread.updated_at)}</span>
                    {isGeneralThread(thread.id) && (
                      <span className="ask-general-badge">{GENERAL_THREAD_LABEL}</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="ask-thread" aria-label="Ask thread">
          {threadId && currentThread && (
            <div className="ask-thread-head">
              <div>
                <h2>{currentThread.title || 'Ask thread'}</h2>
                <span className="note-meta">
                  {messages.length} message{messages.length === 1 ? '' : 's'}
                </span>
              </div>
              {generalThread && (
                <span className="ask-general-badge" title="Started without documents">
                  {GENERAL_THREAD_LABEL}
                </span>
              )}
            </div>
          )}

          {activeError && (
            <p className="form-error" role="alert">
              {activeError}
            </p>
          )}

          <div className="ask-transcript" role="log" aria-live="polite" aria-label="Ask transcript">
            {!threadId || messages.length === 0 ? (
              <div className="ask-empty">
                <p className="eyebrow">{threadId ? 'Ask a first question' : 'Start a thread'}</p>
                <h2>
                  {documents.length > 0
                    ? `Ask ${persona?.name ?? 'your guide'} about your documents.`
                    : 'No documents yet — add files or ask without them.'}
                </h2>
                <p className="field-hint">
                  Every answer stays on this page with its thread; citations appear only when the
                  answer includes source markers.
                </p>
                {!voiceReady && voiceStatus && !voiceStatus.configured && (
                  <p className="note-meta">Read aloud needs the voice helper; text answers work now.</p>
                )}
                {documents.length === 0 && (
                  <Button variant="secondary" size="sm" onClick={() => void startThread(true)} disabled={!persona || busy}>
                    Ask without documents
                  </Button>
                )}
              </div>
            ) : (
              messages
                .filter((message) => message.role !== 'system')
                .map((message) => (
                  <GroundedMessage
                    key={message.id}
                    message={message}
                    documents={documents}
                    personaName={persona?.name ?? 'Guide'}
                    isLatestAssistant={
                      message.role === 'assistant' &&
                      message.id === lastAssistantId &&
                      !busy &&
                      !pendingAction
                    }
                    generalThread={generalThread}
                    reading={readingId === message.id}
                    onReadAloud={(item) => void readAloud(item)}
                    onSaveAsNote={(item) => void saveAsNote(item)}
                    onTurnIntoClip={turnIntoClip}
                    onOpenSource={(source) => setSelectedSource(source)}
                    onAddDocument={() => {
                      if (isMobile) setDocsSheetOpen(true);
                      window.setTimeout(() => {
                        const input = document.getElementById('ask-document-input') as HTMLInputElement | null;
                        input?.click();
                      }, 50);
                    }}
                    onAskGeneral={askGeneralFromNoCoverage}
                  />
                ))
            )}
            {busy && <Spinner label="Reading your documents…" />}
            {pendingAction && (
              <div className="approval-card" role="group" aria-label="Approval required">
                <p className="approval-title">Approval required · {pendingAction.tool_name}</p>
                <p className="approval-summary">{pendingAction.summary}</p>
                <div className="approval-actions">
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      if (threadId ?? activeConversationId) {
                        void resolveApproval((threadId ?? activeConversationId)!, true);
                      }
                    }}
                  >
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      if (threadId ?? activeConversationId) {
                        void resolveApproval((threadId ?? activeConversationId)!, false);
                      }
                    }}
                  >
                    Decline
                  </Button>
                </div>
                <p className="approval-note">
                  Side effects only happen after you approve them on this screen.
                </p>
              </div>
            )}
          </div>

          <form
            className="composer ask-composer"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <label className="sr-only" htmlFor="ask-composer-input">
              Message {persona?.name ?? 'guide'}
            </label>
            <textarea
              id="ask-composer-input"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  void submit();
                }
              }}
              rows={1}
              maxLength={8000}
              placeholder={persona ? `Ask ${persona.name} a question…` : 'Ask a question…'}
              disabled={busy || !persona}
            />
            <Button type="submit" className="ask-send-button" disabled={busy || !draft.trim() || !persona}>
              Send
            </Button>
          </form>
        </section>

        {!isMobile && <aside className="ask-docs-rail" aria-label="Documents">{documentsRail}</aside>}
      </div>

      <SourcePanel source={selectedSource} onClose={() => setSelectedSource(null)} />

      {isMobile && (
        <Sheet
          open={docsSheetOpen}
          titleId="ask-docs-sheet-title"
          side="bottom"
          onClose={() => setDocsSheetOpen(false)}
        >
          <div className="ask-docs-sheet-head">
            <h2 id="ask-docs-sheet-title">Documents</h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Close documents"
              onClick={() => setDocsSheetOpen(false)}
            >
              <Icon name="close" size={18} />
            </button>
          </div>
          {documentsRail}
        </Sheet>
      )}
    </div>
  );
}
