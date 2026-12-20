import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  createProvenanceRecord,
  createProvenanceRecordFromScan,
  deleteProvenanceRecord,
  provenanceInfo,
  provenanceRecords,
  scanProvenanceDocument,
  updateProvenanceRecord,
  verifyProvenanceRecord,
  type MediaDeskInfo,
  type MediaDeskRecord,
  type ProvenanceScanSuggestion,
  type ProvenanceVerification,
} from '../../api/provenance';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function MediaDeskStudio() {
  const [info, setInfo] = useState<MediaDeskInfo | null>(null);
  const [records, setRecords] = useState<MediaDeskRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [creator, setCreator] = useState('');
  const [source, setSource] = useState('');
  const [licence, setLicence] = useState('');
  const [status, setStatus] = useState('unknown');
  const [notes, setNotes] = useState('');
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState('');
  const [copiedHash, setCopiedHash] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verification, setVerification] = useState<ProvenanceVerification | null>(null);
  const [scanDocFile, setScanDocFile] = useState<File | null>(null);
  const [scanningDoc, setScanningDoc] = useState(false);
  const [creatingFromScan, setCreatingFromScan] = useState(false);
  const [scanSuggestion, setScanSuggestion] = useState<ProvenanceScanSuggestion | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([provenanceInfo().catch(() => null), provenanceRecords()])
      .then(([infoData, data]) => {
        if (cancelled) return;
        setInfo(infoData);
        setRecords(data.records);
        setSelectedId((current) => current ?? data.records[0]?.id ?? null);
      })
      .catch((caught) => {
        if (!cancelled) setError(errorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selected = useMemo(
    () => records.find((record) => record.id === selectedId) ?? null,
    [records, selectedId],
  );
  const filteredRecords = useMemo(() => {
    const query = filter.trim().toLowerCase();
    if (!query) return records;
    return records.filter((record) =>
      [
        record.title,
        record.creator,
        record.source,
        record.licence,
        record.disclosure_title,
        record.sha256,
        record.original_filename,
      ]
        .join(' ')
        .toLowerCase()
        .includes(query),
    );
  }, [records, filter]);
  const [editStatus, setEditStatus] = useState('unknown');
  const [editingDetails, setEditingDetails] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editCreator, setEditCreator] = useState('');
  const [editSource, setEditSource] = useState('');
  const [editLicence, setEditLicence] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingDetails, setSavingDetails] = useState(false);
  useEffect(() => {
    if (!selected) return;
    setEditStatus(selected.disclosure_status);
    setEditTitle(selected.title);
    setEditCreator(selected.creator ?? '');
    setEditSource(selected.source ?? '');
    setEditLicence(selected.licence ?? '');
    setEditNotes(selected.notes ?? '');
  }, [
    selected?.id,
    selected?.disclosure_status,
    selected?.title,
    selected?.creator,
    selected?.source,
    selected?.licence,
    selected?.notes,
  ]);
  useEffect(() => {
    setVerification(null);
    setCopiedHash(false);
    setEditingDetails(false);
  }, [selected?.id]);

  function startEditDetails() {
    if (!selected) return;
    setEditTitle(selected.title);
    setEditCreator(selected.creator ?? '');
    setEditSource(selected.source ?? '');
    setEditLicence(selected.licence ?? '');
    setEditNotes(selected.notes ?? '');
    setEditingDetails(true);
  }

  async function handleSaveDetails() {
    if (!selected || savingDetails) return;
    if (!editTitle.trim()) {
      setError('Title cannot be empty.');
      return;
    }
    setSavingDetails(true);
    setError(null);
    try {
      replaceRecord(
        await updateProvenanceRecord(selected.id, {
          title: editTitle.trim(),
          creator: editCreator.trim(),
          source: editSource.trim(),
          licence: editLicence.trim(),
          disclosureStatus: editStatus,
          notes: editNotes.trim(),
        }),
      );
      setEditingDetails(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingDetails(false);
    }
  }

  async function handleCopyHash() {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(selected.sha256);
      setCopiedHash(true);
    } catch {
      setError('Could not copy the SHA-256 hash to the clipboard.');
    }
  }

  async function handleVerifyHash() {
    if (!selected || verifying) return;
    setVerifying(true);
    setError(null);
    try {
      setVerification(await verifyProvenanceRecord(selected.id));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setVerifying(false);
    }
  }

  function replaceRecord(updated: MediaDeskRecord) {
    setRecords((previous) =>
      previous.map((record) => (record.id === updated.id ? updated : record)),
    );
  }

  async function handleScanDocument() {
    if (!scanDocFile || scanningDoc) return;
    setScanningDoc(true);
    setError(null);
    try {
      const suggestion = await scanProvenanceDocument(scanDocFile);
      setScanSuggestion(suggestion);
      setTitle(suggestion.title);
      setSource(suggestion.source);
      setNotes(suggestion.notes);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setScanningDoc(false);
    }
  }

  async function handleCreateFromScan() {
    if (!scanDocFile || creatingFromScan) return;
    setCreatingFromScan(true);
    setError(null);
    try {
      const record = await createProvenanceRecordFromScan(scanDocFile);
      setRecords((previous) => [record, ...previous]);
      setSelectedId(record.id);
      setScanSuggestion(null);
      setScanDocFile(null);
      setTitle('');
      setCreator('');
      setSource('');
      setLicence('');
      setStatus('unknown');
      setNotes('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreatingFromScan(false);
    }
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (!file || creating) return;
    setCreating(true);
    setError(null);
    try {
      const record = await createProvenanceRecord({
        file,
        title,
        creator,
        source,
        licence,
        disclosureStatus: status,
        notes,
      });
      setRecords((previous) => [record, ...previous]);
      setSelectedId(record.id);
      setFile(null);
      setTitle('');
      setCreator('');
      setSource('');
      setLicence('');
      setStatus('unknown');
      setNotes('');
      if (fileRef.current) fileRef.current.value = '';
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveStatus() {
    if (!selected || saving) return;
    setSaving(true);
    setError(null);
    try {
      replaceRecord(
        await updateProvenanceRecord(selected.id, { disclosureStatus: editStatus }),
      );
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(recordId: string) {
    setError(null);
    try {
      await deleteProvenanceRecord(recordId);
      const remaining = records.filter((record) => record.id !== recordId);
      setRecords(remaining);
      if (selectedId === recordId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <div className="studio-page mv-studio">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Provenance / Media Desk Studio</p>
          <h1>Keep a local media ledger and disclosure pages</h1>
          <p className="studio-lede">
            Record incoming media with a local copy, SHA-256 hash, source, licence and an explicit
            disclosure status, then export a self-contained HTML disclosure page. This is not a
            C2PA signature and does not independently prove authorship.
          </p>
        </div>
        <Link className="text-button" to="/studios">
          All studios
        </Link>
      </div>

      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="field-hint">Opening Media Desk…</p>}

      <div className="creator-grid mv-grid">
        <section className="creator-card" aria-label="Register media">
          <p className="eyebrow">Step 1</p>
          <h2>Register a file</h2>
          <div className="creator-form">
            <h3>Scan a document for a new record</h3>
            <label className="field">
              <span className="field-label">Document to scan</span>
              <input
                type="file"
                accept=".txt,.md,.csv,.docx,.pdf,image/*,text/plain,text/markdown,text/csv"
                disabled={scanningDoc}
                onChange={(event) => setScanDocFile(event.target.files?.[0] ?? null)}
              />
              {scanDocFile && <span className="field-hint">{scanDocFile.name}</span>}
            </label>
            <div className="creator-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={scanningDoc || !scanDocFile}
                onClick={() => void handleScanDocument()}
              >
                {scanningDoc ? 'Scanning document...' : 'Scan document'}
              </button>
            </div>
            {scanSuggestion && (
              <div className="clean-result" aria-label="Scanned record suggestion">
                <div className="creator-result-head">
                  <div>
                    <strong>{scanSuggestion.title}</strong>
                    <p className="field-hint">
                      {scanSuggestion.scan.filename} - {scanSuggestion.scan.words} words -{' '}
                      {scanSuggestion.label}
                    </p>
                  </div>
                </div>
                <p className="creator-note">{scanSuggestion.note}</p>
                <pre className="scan-text" aria-label="Extracted document text">
                  {scanSuggestion.scan.text.slice(0, 2000)}
                </pre>
                <div className="creator-actions">
                  <button
                    type="button"
                    className="primary-button"
                    disabled={creatingFromScan || !scanDocFile}
                    onClick={() => void handleCreateFromScan()}
                  >
                    {creatingFromScan ? 'Creating record...' : 'Create record from scan'}
                  </button>
                </div>
              </div>
            )}
          </div>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">File</span>
              <input ref={fileRef} type="file" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
            </label>
            <label className="field">
              <span className="field-label">Title</span>
              <input value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <div className="mv-scene-row">
              <label className="field">
                <span className="field-label">Creator</span>
                <input value={creator} maxLength={120} onChange={(event) => setCreator(event.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Licence</span>
                <input
                  value={licence}
                  maxLength={160}
                  placeholder="e.g. CC BY 4.0"
                  onChange={(event) => setLicence(event.target.value)}
                />
              </label>
            </div>
            <label className="field">
              <span className="field-label">Source</span>
              <input value={source} maxLength={300} onChange={(event) => setSource(event.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Disclosure status</span>
              <select value={status} onChange={(event) => setStatus(event.target.value)}>
                {(info?.statuses ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Notes</span>
              <textarea rows={2} value={notes} maxLength={2000} onChange={(event) => setNotes(event.target.value)} />
            </label>
            {info && <p className="creator-note">{info.note}</p>}
            <div className="creator-actions">
              <button type="submit" className="primary-button" disabled={creating || !file}>
                {creating ? 'Registering locally…' : 'Register media'}
              </button>
            </div>
          </form>
          <p className="eyebrow mv-list-label">Ledger</p>
          <div className="creator-actions">
            <a
              className="secondary-button"
              href="/api/provenance/ledger.csv"
              download="media-ledger.csv"
            >
              Download ledger CSV
            </a>
          </div>
          <label className="field">
            <span className="field-label">Filter ledger</span>
            <input
              type="search"
              value={filter}
              placeholder="Title, creator, source, licence or SHA-256"
              onChange={(event) => setFilter(event.target.value)}
            />
          </label>
          {records.length === 0 && !loading ? (
            <p className="field-hint">No records yet.</p>
          ) : filteredRecords.length === 0 ? (
            <p className="field-hint">No records match this filter.</p>
          ) : (
            <ul className="mv-project-list">
              {filteredRecords.map((record) => (
                <li key={record.id}>
                  <button
                    type="button"
                    className={`mv-project-item ${record.id === selectedId ? 'is-active' : ''}`.trim()}
                    onClick={() => setSelectedId(record.id)}
                  >
                    <strong>{record.title}</strong>
                    <span>
                      {record.disclosure_title} · {record.sha256.slice(0, 12)}…
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="creator-card" aria-label="Record details">
          <p className="eyebrow">Step 2</p>
          <h2>Disclosure record</h2>
          {selected ? (
            <div className="clean-result">
              <div className="clean-result-head">
                <div>
                  <strong>{selected.title}</strong>
                  <p className="field-hint">
                    {selected.creator || 'Unknown creator'} · {selected.licence || 'No licence stated'}
                  </p>
                </div>
                <span className="imagine-badge">{selected.disclosure_title}</span>
              </div>
              <p className="field-hint">
                {selected.media_type} · {selected.bytes} bytes · SHA-256 <code>{selected.sha256}</code>
              </p>
              <div className="creator-actions">
                <button
                  type="button"
                  className="text-button"
                  onClick={() => void handleCopyHash()}
                >
                  {copiedHash ? 'SHA-256 copied' : 'Copy SHA-256'}
                </button>
              </div>
              {selected.notes && <p className="mv-scene-lyrics">{selected.notes}</p>}
              <div className="mv-scene-row">
                <label className="field">
                  <span className="field-label">Update disclosure status</span>
                  <select value={editStatus} onChange={(event) => setEditStatus(event.target.value)}>
                    {(info?.statuses ?? []).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={saving || editStatus === selected.disclosure_status}
                  onClick={() => void handleSaveStatus()}
                >
                  {saving ? 'Saving…' : 'Save status'}
                </button>
              </div>
              {!editingDetails ? (
                <div className="creator-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={startEditDetails}
                  >
                    Edit record details
                  </button>
                </div>
              ) : (
                <div className="creator-form">
                  <h3>Edit record details</h3>
                  <label className="field">
                    <span className="field-label">Record title</span>
                    <input
                      value={editTitle}
                      maxLength={160}
                      onChange={(event) => setEditTitle(event.target.value)}
                    />
                  </label>
                  <div className="mv-scene-row">
                    <label className="field">
                      <span className="field-label">Record creator</span>
                      <input
                        value={editCreator}
                        maxLength={120}
                        onChange={(event) => setEditCreator(event.target.value)}
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Record licence</span>
                      <input
                        value={editLicence}
                        maxLength={160}
                        placeholder="e.g. CC BY 4.0"
                        onChange={(event) => setEditLicence(event.target.value)}
                      />
                    </label>
                  </div>
                  <label className="field">
                    <span className="field-label">Record source</span>
                    <input
                      value={editSource}
                      maxLength={300}
                      onChange={(event) => setEditSource(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Record notes</span>
                    <textarea
                      rows={2}
                      value={editNotes}
                      maxLength={2000}
                      onChange={(event) => setEditNotes(event.target.value)}
                    />
                  </label>
                  <div className="creator-actions">
                    <button
                      type="button"
                      className="primary-button"
                      disabled={savingDetails || !editTitle.trim()}
                      onClick={() => void handleSaveDetails()}
                    >
                      {savingDetails ? 'Saving…' : 'Save details'}
                    </button>
                    <button
                      type="button"
                      className="text-button"
                      disabled={savingDetails}
                      onClick={() => setEditingDetails(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
              <div className="creator-actions">
                <a className="primary-button" href={selected.export_url} download={`${selected.id}-disclosure.html`}>
                  Download disclosure HTML
                </a>
                <a
                  className="secondary-button"
                  href={selected.export_url.replace('format=html', 'format=pdf')}
                  download={`${selected.id}-disclosure.pdf`}
                >
                  Download disclosure PDF
                </a>
                <a
                  className="secondary-button"
                  href={selected.export_url.replace('format=html', 'format=json')}
                  download={`${selected.id}-disclosure.json`}
                >
                  Download disclosure JSON
                </a>
                <a className="secondary-button" href={selected.page_url} target="_blank" rel="noreferrer">
                  Open disclosure page
                </a>
                <a className="text-button" href={selected.file_url} target="_blank" rel="noreferrer">
                  Open stored file
                </a>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={verifying}
                  onClick={() => void handleVerifyHash()}
                >
                  {verifying ? 'Checking hash...' : 'Verify file hash'}
                </button>
                <button type="button" className="text-button" onClick={() => void handleDelete(selected.id)}>
                  Delete record
                </button>
              </div>
              {verification && (
                <p
                  className={verification.matches ? 'settings-saved' : 'form-error'}
                  role="status"
                >
                  {verification.note}
                  {!verification.matches && verification.actual_sha256
                    ? ` Actual SHA-256: ${verification.actual_sha256}`
                    : ''}
                </p>
              )}
              {verification?.media_error && (
                <p className="field-hint">Local media check: {verification.media_error}</p>
              )}
              {verification?.media_verify && (
                <div className="clean-result" aria-label="Local media verification">
                  <div className="creator-result-head">
                    <div>
                      <strong>{verification.media_verify.label}</strong>
                      <p className="field-hint">
                        {verification.media_verify.filename} ·{' '}
                        {verification.media_verify.size_bytes.toLocaleString()} bytes
                      </p>
                    </div>
                  </div>
                  <ul className="verify-checks">
                    {verification.media_verify.checks.map((check) => (
                      <li key={check.id} className={`verify-check is-${check.status}`}>
                        <span className="verify-check-status">{check.status}</span>
                        <div>
                          <strong>{check.label}</strong>
                          <p>{check.detail}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <p className="creator-note">{verification.media_verify.note}</p>
                </div>
              )}
              <p className="creator-note">{selected.note}</p>
            </div>
          ) : (
            <p className="field-hint">Register or pick a file to see its ledger record.</p>
          )}
        </section>
      </div>
    </div>
  );
}
