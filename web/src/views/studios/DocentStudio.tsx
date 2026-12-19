import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addDocentItem,
  approveDocentItem,
  deleteDocentItem,
  docentAsk,
  docentCorpus,
  docentEntry,
  docentPack,
  docentReport,
  docentTransparency,
  updateDocentItem,
  updateDocentPack,
  type DocentAnswer,
  type DocentEntry,
  type DocentItem,
  type DocentPack,
  type DocentReport,
} from '../../api/studios';
import { renderEntryKitPng } from './entryKit';
import { copyToClipboard, triggerBlobDownload } from './utils';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function defaultOrigin(): string {
  return typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
}

export function DocentStudio() {
  const [pack, setPack] = useState<DocentPack | null>(null);
  const [items, setItems] = useState<DocentItem[]>([]);
  const [report, setReport] = useState<DocentReport | null>(null);
  const [entry, setEntry] = useState<DocentEntry | null>(null);
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [tentUrl, setTentUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [packTitle, setPackTitle] = useState('');
  const [packVenue, setPackVenue] = useState('');
  const [packCurator, setPackCurator] = useState('');
  const [savingPack, setSavingPack] = useState(false);

  const [newQuestion, setNewQuestion] = useState('');
  const [newAnswer, setNewAnswer] = useState('');
  const [newSourceTitle, setNewSourceTitle] = useState('');
  const [newSourceUrl, setNewSourceUrl] = useState('');
  const [newCurator, setNewCurator] = useState('');
  const [adding, setAdding] = useState(false);
  const [itemError, setItemError] = useState<string | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editQuestion, setEditQuestion] = useState('');
  const [editAnswer, setEditAnswer] = useState('');

  const [previewQuestion, setPreviewQuestion] = useState('');
  const [previewAnswer, setPreviewAnswer] = useState<DocentAnswer | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [studioUrl, setStudioUrl] = useState(() => defaultOrigin());
  const [buildingKit, setBuildingKit] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const applyPack = useCallback((data: DocentPack) => {
    setPack(data);
    setPackTitle(data.title);
    setPackVenue(data.venue);
    setPackCurator(data.curator_name);
    setNewCurator((current) => current || data.curator_name || 'Curator');
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [packData, corpus, reportData, entryData] = await Promise.all([
        docentPack(),
        docentCorpus(),
        docentReport().catch(() => null),
        docentEntry(defaultOrigin()).catch(() => null),
      ]);
      applyPack(packData);
      setItems(corpus.items);
      setReport(reportData);
      if (entryData) setEntry(entryData);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, [applyPack]);

  useEffect(() => {
    void load();
  }, [load]);

  const toCurate = useMemo(() => items.filter((item) => !item.approved), [items]);
  const approved = useMemo(() => items.filter((item) => item.approved), [items]);

  async function buildPosterImages(entryData: DocentEntry, packData: DocentPack) {
    const input = {
      venue: packData.venue,
      title: packData.title,
      payload: entryData.qr_payload,
      label: entryData.fictional_character_label,
      disclosure: packData.ai_disclosure,
      curator: packData.curator_name,
    };
    try {
      const [poster, tent] = await Promise.all([
        renderEntryKitPng(input, 'poster'),
        renderEntryKitPng(input, 'tent'),
      ]);
      setPosterUrl(poster);
      setTentUrl(tent);
    } catch {
      setPosterUrl(null);
      setTentUrl(null);
    }
  }

  async function savePack(event: React.FormEvent) {
    event.preventDefault();
    if (savingPack) return;
    setSavingPack(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateDocentPack({
        title: packTitle.trim(),
        venue: packVenue.trim(),
        curator_name: packCurator.trim(),
      });
      applyPack(updated);
      setNotice('Docent pack saved.');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingPack(false);
    }
  }

  async function addItem(event: React.FormEvent) {
    event.preventDefault();
    if (adding) return;
    setAdding(true);
    setItemError(null);
    try {
      const item = await addDocentItem({
        question: newQuestion.trim(),
        answer: newAnswer.trim(),
        source_title: newSourceTitle.trim(),
        source_url: newSourceUrl.trim(),
        curator_name: (newCurator || pack?.curator_name || 'Curator').trim(),
        approved: false,
      });
      setItems((previous) => [item, ...previous]);
      setNewQuestion('');
      setNewAnswer('');
      setNewSourceTitle('');
      setNewSourceUrl('');
      setNotice('Added to the to-curate queue. Approve it before it can answer visitors.');
    } catch (caught) {
      setItemError(errorMessage(caught));
    } finally {
      setAdding(false);
    }
  }

  async function approveItem(item: DocentItem) {
    const curator = pack?.curator_name?.trim() || 'Curator';
    setBusyItemId(item.id);
    setItemError(null);
    try {
      const updated = await approveDocentItem(item.id, curator);
      setItems((previous) => previous.map((entryItem) => (entryItem.id === updated.id ? updated : entryItem)));
      setNotice('Approved. This entry can now answer visitors with its source.');
    } catch (caught) {
      setItemError(errorMessage(caught));
    } finally {
      setBusyItemId(null);
    }
  }

  function beginEdit(item: DocentItem) {
    setEditingId(item.id);
    setEditQuestion(item.question);
    setEditAnswer(item.answer);
  }

  async function saveEdit(item: DocentItem) {
    setBusyItemId(item.id);
    setItemError(null);
    try {
      const updated = await updateDocentItem(item.id, {
        question: editQuestion.trim(),
        answer: editAnswer.trim(),
      });
      setItems((previous) => previous.map((entryItem) => (entryItem.id === updated.id ? updated : entryItem)));
      setEditingId(null);
      setNotice('Saved. Edited entries return to the to-curate queue for re-approval.');
    } catch (caught) {
      setItemError(errorMessage(caught));
    } finally {
      setBusyItemId(null);
    }
  }

  async function removeItem(item: DocentItem) {
    setBusyItemId(item.id);
    setItemError(null);
    try {
      await deleteDocentItem(item.id);
      setItems((previous) => previous.filter((entryItem) => entryItem.id !== item.id));
    } catch (caught) {
      setItemError(errorMessage(caught));
    } finally {
      setBusyItemId(null);
    }
  }

  async function askPreview(event: React.FormEvent) {
    event.preventDefault();
    if (!previewQuestion.trim() || previewBusy) return;
    setPreviewBusy(true);
    setPreviewError(null);
    try {
      setPreviewAnswer(await docentAsk(previewQuestion.trim()));
    } catch (caught) {
      setPreviewError(errorMessage(caught));
    } finally {
      setPreviewBusy(false);
    }
  }

  async function buildEntryKit() {
    if (buildingKit) return;
    setBuildingKit(true);
    setError(null);
    try {
      const data = await docentEntry(studioUrl.trim());
      setEntry(data);
      if (pack) await buildPosterImages(data, pack);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBuildingKit(false);
    }
  }

  async function copy(value: string, key: string) {
    const ok = await copyToClipboard(value);
    if (ok) setCopied(key);
  }

  function downloadPoster(layout: 'poster' | 'tent') {
    const url = layout === 'poster' ? posterUrl : tentUrl;
    if (!url) return;
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = layout === 'poster' ? 'docent-poster.png' : 'docent-table-tent.png';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  async function downloadTransparency() {
    try {
      const record = await docentTransparency();
      const blob = new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' });
      triggerBlobDownload(blob, 'docent-transparency.json');
      setNotice('Transparency record downloaded.');
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <div className="docent-studio">
      <div className="studios-breadcrumb">
        <Link to="/studios">← All studios</Link>
      </div>
      <header className="studios-view-head">
        <p className="eyebrow">Curator Docent</p>
        <h1>Curator desk</h1>
        <p className="studios-shelf-sub">
          Visitors only ever hear answers from curator-approved notes. Every answer shows its
          source, and the AI-docent label never disappears.
        </p>
      </header>

      {pack && (
        <div className="docent-label-banner" role="status">
          <strong>{pack.fictional_label}</strong>
          <span>{pack.ai_disclosure}</span>
          <span className="docent-ai-chip">AI-generated</span>
        </div>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="settings-saved" role="status">
          {notice}
        </p>
      )}
      {loading && <p className="field-hint">Opening curator desk…</p>}

      <div className="docent-grid">
        <section className="docent-card" aria-label="Docent pack">
          <p className="eyebrow">Pack</p>
          <h2>Venue details</h2>
          <form className="docent-form" onSubmit={(event) => void savePack(event)}>
            <label className="field">
              <span className="field-label">Pack title</span>
              <input
                type="text"
                value={packTitle}
                maxLength={120}
                onChange={(event) => setPackTitle(event.target.value)}
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Venue</span>
              <input
                type="text"
                value={packVenue}
                maxLength={120}
                onChange={(event) => setPackVenue(event.target.value)}
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Curator name</span>
              <input
                type="text"
                value={packCurator}
                maxLength={120}
                onChange={(event) => setPackCurator(event.target.value)}
              />
            </label>
            <button type="submit" className="primary-button" disabled={savingPack}>
              {savingPack ? 'Saving…' : 'Save pack'}
            </button>
          </form>
        </section>

        <section className="docent-card" aria-label="Preview visitor answer">
          <p className="eyebrow">Preview</p>
          <h2>Try a visitor question</h2>
          <form className="docent-form" onSubmit={(event) => void askPreview(event)}>
            <label className="field">
              <span className="field-label">Visitor question</span>
              <input
                type="text"
                value={previewQuestion}
                maxLength={300}
                onChange={(event) => setPreviewQuestion(event.target.value)}
                placeholder="When was the tower built?"
              />
            </label>
            <button type="submit" className="ui-button ui-button-secondary" disabled={previewBusy}>
              {previewBusy ? 'Checking approved notes…' : 'Ask the docent'}
            </button>
          </form>
          {previewError && (
            <p className="form-error" role="alert">
              {previewError}
            </p>
          )}
          {previewAnswer && (
            <div className="docent-answer" role="status">
              <span className="docent-ai-chip">AI-generated</span>
              <p>{previewAnswer.answer}</p>
              {previewAnswer.answered ? (
                <ul className="docent-citations">
                  {previewAnswer.citations.map((citation) => (
                    <li key={citation.item_id}>
                      Source:{' '}
                      {citation.source_url ? (
                        <a href={citation.source_url} target="_blank" rel="noreferrer">
                          {citation.source_title}
                        </a>
                      ) : (
                        citation.source_title
                      )}
                      {citation.approved_by ? ` · approved by ${citation.approved_by}` : ''}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="field-hint">Fallback answer: a visitor is pointed to staff.</p>
              )}
            </div>
          )}
        </section>
      </div>

      <section className="docent-card" aria-label="Add corpus entry">
        <p className="eyebrow">Corpus</p>
        <h2>Add an entry for curation</h2>
        <form className="docent-form docent-add-form" onSubmit={(event) => void addItem(event)}>
          <label className="field">
            <span className="field-label">Visitor question</span>
            <input
              type="text"
              value={newQuestion}
              maxLength={300}
              onChange={(event) => setNewQuestion(event.target.value)}
              required
            />
          </label>
          <label className="field">
            <span className="field-label">Approved answer</span>
            <textarea
              rows={3}
              value={newAnswer}
              maxLength={2000}
              onChange={(event) => setNewAnswer(event.target.value)}
              required
            />
          </label>
          <div className="docent-form-row">
            <label className="field">
              <span className="field-label">Source title</span>
              <input
                type="text"
                value={newSourceTitle}
                maxLength={200}
                onChange={(event) => setNewSourceTitle(event.target.value)}
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Source URL (optional)</span>
              <input
                type="url"
                value={newSourceUrl}
                maxLength={500}
                onChange={(event) => setNewSourceUrl(event.target.value)}
                placeholder="https://"
              />
            </label>
            <label className="field">
              <span className="field-label">Curator</span>
              <input
                type="text"
                value={newCurator}
                maxLength={120}
                onChange={(event) => setNewCurator(event.target.value)}
                required
              />
            </label>
          </div>
          {itemError && (
            <p className="form-error" role="alert">
              {itemError}
            </p>
          )}
          <button type="submit" className="primary-button" disabled={adding}>
            {adding ? 'Adding…' : 'Add to to-curate queue'}
          </button>
        </form>
      </section>

      <div className="docent-grid">
        <section className="docent-card" aria-label="To curate">
          <p className="eyebrow">To curate</p>
          <h2>{toCurate.length} pending</h2>
          {toCurate.length === 0 ? (
            <p className="field-hint">Nothing waiting. Unapproved notes can never answer visitors.</p>
          ) : (
            <ul className="docent-item-list">
              {toCurate.map((item) => (
                <li key={item.id} className="docent-item" data-item-id={item.id}>
                  {editingId === item.id ? (
                    <div className="docent-edit-form">
                      <label className="field">
                        <span className="field-label">Question</span>
                        <input
                          type="text"
                          value={editQuestion}
                          onChange={(event) => setEditQuestion(event.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Answer</span>
                        <textarea
                          rows={3}
                          value={editAnswer}
                          onChange={(event) => setEditAnswer(event.target.value)}
                        />
                      </label>
                      <div className="persona-action-row">
                        <button
                          type="button"
                          className="primary-button"
                          disabled={busyItemId === item.id}
                          onClick={() => void saveEdit(item)}
                        >
                          Save edit
                        </button>
                        <button type="button" className="text-button" onClick={() => setEditingId(null)}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <strong>{item.question}</strong>
                      <p>{item.answer}</p>
                      <span className="field-hint">
                        Source: {item.source_title} · {item.curator_name}
                      </span>
                      <div className="persona-action-row">
                        <button
                          type="button"
                          className="primary-button"
                          disabled={busyItemId === item.id}
                          onClick={() => void approveItem(item)}
                        >
                          Approve
                        </button>
                        <button type="button" className="text-button" onClick={() => beginEdit(item)}>
                          Edit
                        </button>
                        <button
                          type="button"
                          className="text-button danger-text"
                          disabled={busyItemId === item.id}
                          onClick={() => void removeItem(item)}
                        >
                          Delete
                        </button>
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="docent-card" aria-label="Approved corpus">
          <p className="eyebrow">Approved</p>
          <h2>{approved.length} live answers</h2>
          {approved.length === 0 ? (
            <p className="field-hint">Approve an entry to let the docent answer with it.</p>
          ) : (
            <ul className="docent-item-list">
              {approved.map((item) => (
                <li key={item.id} className="docent-item" data-item-id={item.id}>
                  <strong>{item.question}</strong>
                  <p>{item.answer}</p>
                  <span className="field-hint">
                    Source: {item.source_title}
                    {item.approved_by ? ` · approved by ${item.approved_by}` : ''}
                  </span>
                  <div className="persona-action-row">
                    <button type="button" className="text-button" onClick={() => beginEdit(item)}>
                      Edit
                    </button>
                    <button
                      type="button"
                      className="text-button danger-text"
                      disabled={busyItemId === item.id}
                      onClick={() => void removeItem(item)}
                    >
                      Delete
                    </button>
                  </div>
                  {editingId === item.id && (
                    <div className="docent-edit-form">
                      <label className="field">
                        <span className="field-label">Question</span>
                        <input
                          type="text"
                          value={editQuestion}
                          onChange={(event) => setEditQuestion(event.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Answer</span>
                        <textarea
                          rows={3}
                          value={editAnswer}
                          onChange={(event) => setEditAnswer(event.target.value)}
                        />
                      </label>
                      <div className="persona-action-row">
                        <button
                          type="button"
                          className="primary-button"
                          disabled={busyItemId === item.id}
                          onClick={() => void saveEdit(item)}
                        >
                          Save edit
                        </button>
                        <button type="button" className="text-button" onClick={() => setEditingId(null)}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="docent-card" aria-label="Entry kit">
        <p className="eyebrow">Entry kit</p>
        <h2>QR poster, table tent and kiosk link</h2>
        <div className="docent-form-row">
          <label className="field">
            <span className="field-label">Studio URL for printed QR codes</span>
            <input
              type="url"
              value={studioUrl}
              onChange={(event) => setStudioUrl(event.target.value)}
              placeholder="https://your-studio.example"
            />
          </label>
          <div className="persona-action-row">
            <button
              type="button"
              className="primary-button"
              disabled={buildingKit}
              onClick={() => void buildEntryKit()}
            >
              {buildingKit ? 'Building kit…' : 'Build entry kit'}
            </button>
            <Link className="ui-button ui-button-secondary" to="/kiosk" target="_blank">
              Open visitor kiosk
            </Link>
          </div>
        </div>
        {entry && pack && (
          <div className="docent-entry-kit">
            <div className="docent-kit-copy">
              <h3>{pack.title}</h3>
              <p className="field-hint">
                Visitors open this read-only page, scan the QR code or tap an NFC tag. It always
                shows the AI-docent label, sources and staff contact.
              </p>
              <label className="field">
                <span className="field-label">Kiosk / entry URL</span>
                <input type="text" readOnly value={entry.entry_url} />
              </label>
              <div className="persona-action-row">
                <button
                  type="button"
                  className="ui-button ui-button-secondary"
                  onClick={() => void copy(entry.entry_url, 'url')}
                >
                  {copied === 'url' ? 'Copied' : 'Copy kiosk URL'}
                </button>
                <button
                  type="button"
                  className="ui-button ui-button-secondary"
                  onClick={() => void copy(entry.nfc_ndef_record.payload, 'nfc')}
                >
                  {copied === 'nfc' ? 'Copied' : 'Copy NFC payload'}
                </button>
                <a
                  className="ui-button ui-button-secondary"
                  href={entry.entry_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Test on this device
                </a>
                <button
                  type="button"
                  className="ui-button ui-button-secondary"
                  disabled={!posterUrl}
                  onClick={() => downloadPoster('poster')}
                >
                  Download QR poster (PNG)
                </button>
                <button
                  type="button"
                  className="ui-button ui-button-secondary"
                  disabled={!tentUrl}
                  onClick={() => downloadPoster('tent')}
                >
                  Download table tent (PNG)
                </button>
                <button
                  type="button"
                  className="ui-button ui-button-secondary"
                  onClick={() => {
                    if (typeof window !== 'undefined' && typeof window.print === 'function') {
                      window.print();
                    }
                  }}
                >
                  Print poster (PDF)
                </button>
              </div>
            </div>
            {posterUrl ? (
              <img className="docent-poster-preview" src={posterUrl} alt="QR poster preview" />
            ) : (
              <div className="docent-qr-fallback" aria-label="QR payload">
                <code>{entry.qr_payload}</code>
              </div>
            )}
          </div>
        )}
        <div className="docent-print-sheet" aria-hidden="true">
          {pack && entry && (
            <>
              <h1>{pack.title}</h1>
              <p>{pack.venue} · Ask our AI docent</p>
              <p>{entry.qr_payload}</p>
              <p>{pack.fictional_label}</p>
              <p>{pack.ai_disclosure}</p>
            </>
          )}
        </div>
      </section>

      <section className="docent-card" aria-label="Weekly visitor questions">
        <div className="memoir-section-head">
          <div>
            <p className="eyebrow">Visitor questions</p>
            <h2>Weekly coverage</h2>
          </div>
          <button
            type="button"
            className="ui-button ui-button-secondary"
            onClick={() => void downloadTransparency()}
          >
            Download transparency record
          </button>
        </div>
        {report ? (
          <div className="docent-report">
            <div className="docent-report-stats">
              <div>
                <strong>{report.coverage_percent}%</strong>
                <span>questions covered</span>
              </div>
              <div>
                <strong>{report.total_questions}</strong>
                <span>asked</span>
              </div>
              <div>
                <strong>{report.answered}</strong>
                <span>answered from approved notes</span>
              </div>
              <div>
                <strong>{report.unanswered}</strong>
                <span>pointed to staff</span>
              </div>
              <div>
                <strong>
                  {report.approved_items}/{report.total_items}
                </strong>
                <span>items approved</span>
              </div>
            </div>
            <div className="docent-report-lists">
              <div>
                <h3>Top asked</h3>
                {report.top_questions.length === 0 ? (
                  <p className="field-hint">No questions yet.</p>
                ) : (
                  <ul>
                    {report.top_questions.slice(0, 5).map((entryItem) => (
                      <li key={entryItem.question}>
                        {entryItem.question} <span>· {entryItem.count}×</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <h3>Top unanswered</h3>
                {report.top_unanswered.length === 0 ? (
                  <p className="field-hint">Every question found an approved note.</p>
                ) : (
                  <ul>
                    {report.top_unanswered.slice(0, 5).map((entryItem) => (
                      <li key={entryItem.question}>
                        {entryItem.question} <span>· {entryItem.count}×</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        ) : (
          <p className="field-hint">No visitor questions yet.</p>
        )}
      </section>
    </div>
  );
}
