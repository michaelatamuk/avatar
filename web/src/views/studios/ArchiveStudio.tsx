import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  archiveCsvUrl,
  archiveEntries,
  archiveInfo,
  archiveJsonUrl,
  archiveSlideshowUrl,
  createArchiveEntry,
  deleteArchiveEntry,
  renderArchiveLivingPortrait,
  renderArchiveVoice,
  restoreArchiveEntry,
  updateArchiveEntry,
  type ArchiveEntry,
  type ArchiveInfo,
} from '../../api/archive';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function ArchiveStudio() {
  const [info, setInfo] = useState<ArchiveInfo | null>(null);
  const [entries, setEntries] = useState<ArchiveEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [photo, setPhoto] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [dateLabel, setDateLabel] = useState('');
  const [people, setPeople] = useState('');
  const [memory, setMemory] = useState('');
  const [creating, setCreating] = useState(false);
  const [mode, setMode] = useState('restore');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] = useState(false);
  const [eCaption, setECaption] = useState('');
  const [eDate, setEDate] = useState('');
  const [ePeople, setEPeople] = useState('');
  const [eMemory, setEMemory] = useState('');
  const [savingEntry, setSavingEntry] = useState(false);
  const [filter, setFilter] = useState('');
  const [voiceText, setVoiceText] = useState('');
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [livingBusy, setLivingBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([archiveInfo(), archiveEntries()])
      .then(([infoData, entryData]) => {
        if (cancelled) return;
        setInfo(infoData);
        if (infoData.modes[0]?.id) setMode(infoData.modes[0].id);
        setEntries(entryData.entries);
        setSelectedId((current) => current ?? entryData.entries[0]?.id ?? null);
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
    () => entries.find((entry) => entry.id === selectedId) ?? entries[0] ?? null,
    [entries, selectedId],
  );
  const filteredEntries = useMemo(() => {
    const query = filter.trim().toLowerCase();
    if (!query) return entries;
    return entries.filter((entry) =>
      [entry.title, entry.caption, entry.date_label, entry.people, entry.memory]
        .join(' ')
        .toLowerCase()
        .includes(query),
    );
  }, [entries, filter]);

  useEffect(() => {
    setVoiceText(selected?.memory || selected?.caption || '');
  }, [selected?.id, selected?.memory, selected?.caption]);

  function choosePhoto(file: File | null) {
    setError(null);
    if (!file) {
      setPhoto(null);
      return;
    }
    if (file.type && !PHOTO_TYPES.includes(file.type)) {
      setError('Choose a JPG, PNG or WebP photo.');
      setPhoto(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError('That photo is larger than 8 MB. Choose a smaller one.');
      setPhoto(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setPhoto(file);
  }

  function clearPhoto() {
    setPhoto(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (!photo || creating) return;
    setCreating(true);
    setError(null);
    try {
      const entry = await createArchiveEntry({
        image: photo,
        caption,
        dateLabel,
        people,
        memory,
      });
      setEntries((previous) => [entry, ...previous]);
      setSelectedId(entry.id);
      setCaption('');
      setDateLabel('');
      setPeople('');
      setMemory('');
      clearPhoto();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleRestore(entryId: string) {
    if (busyId) return;
    setBusyId(entryId);
    setError(null);
    try {
      const updated = await restoreArchiveEntry(entryId, mode);
      setEntries((previous) =>
        previous.map((entry) => (entry.id === updated.id ? updated : entry)),
      );
      setSelectedId(entryId);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  }

  function startEditEntry(entry: ArchiveEntry) {
    setEditingEntry(true);
    setECaption(entry.caption);
    setEDate(entry.date_label);
    setEPeople(entry.people);
    setEMemory(entry.memory);
  }

  async function handleSaveEntry(entryId: string) {
    if (savingEntry) return;
    setSavingEntry(true);
    setError(null);
    try {
      const updated = await updateArchiveEntry(entryId, {
        caption: eCaption,
        dateLabel: eDate,
        people: ePeople,
        memory: eMemory,
      });
      setEntries((previous) =>
        previous.map((entry) => (entry.id === updated.id ? updated : entry)),
      );
      setEditingEntry(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingEntry(false);
    }
  }

  async function handleDelete(entryId: string) {
    if (busyId) return;
    setBusyId(entryId);
    setError(null);
    try {
      await deleteArchiveEntry(entryId);
      const remaining = entries.filter((entry) => entry.id !== entryId);
      setEntries(remaining);
      if (selectedId === entryId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  }

  async function handleVoiceMemory(entryId: string) {
    if (voiceBusy) return;
    setVoiceBusy(true);
    setError(null);
    try {
      const updated = await renderArchiveVoice(entryId, voiceText);
      setEntries((previous) =>
        previous.map((entry) => (entry.id === updated.id ? updated : entry)),
      );
      if (updated.voice_text) setVoiceText(updated.voice_text);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setVoiceBusy(false);
    }
  }

  async function handleLivingPortrait(entryId: string) {
    if (livingBusy) return;
    setLivingBusy(true);
    setError(null);
    try {
      const updated = await renderArchiveLivingPortrait(entryId);
      setEntries((previous) =>
        previous.map((entry) => (entry.id === updated.id ? updated : entry)),
      );
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLivingBusy(false);
    }
  }

  return (
    <div className="studio-page mv-studio">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Family Archive / Restoration Studio</p>
          <h1>Keep family photos and restore them locally</h1>
          <p className="studio-lede">
            Collect old photos with dates, people and memories. Originals are preserved
            untouched; restored copies are made with the local Enhance service and clearly
            labelled. Export a slideshow as self-contained HTML or PDF.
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
      {loading && <p className="field-hint">Opening Family Archive…</p>}

      <div className="creator-grid mv-grid">
        <section className="creator-card" aria-label="Add archive photo">
          <p className="eyebrow">Step 1</p>
          <h2>Add a family photo</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Photo</span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => choosePhoto(event.target.files?.[0] ?? null)}
              />
              {photo && (
                <span className="field-hint">
                  {photo.name}{' '}
                  <button type="button" className="text-button" onClick={clearPhoto}>
                    Remove
                  </button>
                </span>
              )}
            </label>
            <label className="field">
              <span className="field-label">Caption</span>
              <input
                type="text"
                value={caption}
                maxLength={120}
                placeholder="e.g. Grandmother's garden"
                onChange={(event) => setCaption(event.target.value)}
              />
            </label>
            <div className="mv-scene-row">
              <label className="field">
                <span className="field-label">Date</span>
                <input
                  type="text"
                  value={dateLabel}
                  maxLength={60}
                  placeholder="e.g. Summer 1968"
                  onChange={(event) => setDateLabel(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">People</span>
                <input
                  type="text"
                  value={people}
                  maxLength={160}
                  placeholder="Who is in the photo"
                  onChange={(event) => setPeople(event.target.value)}
                />
              </label>
            </div>
            <label className="field">
              <span className="field-label">Memory or story</span>
              <textarea
                rows={3}
                value={memory}
                maxLength={1000}
                placeholder="What do you remember about this day?"
                onChange={(event) => setMemory(event.target.value)}
              />
            </label>
            {info?.note && <p className="creator-note">{info.note}</p>}
            <div className="creator-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={creating || !photo}
              >
                {creating ? 'Saving locally…' : 'Add to archive'}
              </button>
            </div>
          </form>

          <p className="eyebrow mv-list-label">Archive shelf</p>
          {entries.length > 0 && (
            <label className="field">
              <span className="field-label">Filter photos</span>
              <input
                type="search"
                value={filter}
                placeholder="Caption, date, people or memory"
                onChange={(event) => setFilter(event.target.value)}
              />
            </label>
          )}
          {entries.length === 0 && !loading ? (
            <p className="field-hint">No photos yet. Add the first one above.</p>
          ) : filteredEntries.length === 0 ? (
            <p className="field-hint">No photos match this filter.</p>
          ) : (
            <ul className="mv-project-list">
              {filteredEntries.map((entry) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    className={`mv-project-item ${entry.id === selectedId ? 'is-active' : ''}`.trim()}
                    onClick={() => setSelectedId(entry.id)}
                  >
                    <strong>{entry.title}</strong>
                    <span>
                      {entry.date_label || 'Undated'} ·{' '}
                      {entry.restored ? entry.restored_label : 'Real photo'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="creator-card" aria-label="Restore and export">
          <p className="eyebrow">Step 2</p>
          <h2>Restore and make a slideshow</h2>
          <label className="field">
            <span className="field-label">Restore mode</span>
            <select value={mode} onChange={(event) => setMode(event.target.value)}>
              {(info?.modes ?? []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
            <span className="field-hint">
              Restored copies never overwrite the original and always carry a visible label.
            </span>
          </label>
          {selected ? (
            <div className="clean-result">
              <div className="clean-result-head">
                <div>
                  <strong>{selected.title}</strong>
                  <p className="field-hint">
                    {selected.date_label || 'Undated'}
                    {selected.people ? ` · ${selected.people}` : ''} ·{' '}
                    {selected.restored
                      ? `${selected.restored_width}×${selected.restored_height} restored`
                      : `${selected.width}×${selected.height} original`}
                  </p>
                </div>
                <span className="imagine-badge">
                  {selected.restored ? selected.restored_label : 'Real photo'}
                </span>
              </div>
              {selected.memory && <p className="mv-scene-lyrics">{selected.memory}</p>}
              {editingEntry ? (
                <div className="creator-form">
                  <label className="field">
                    <span className="field-label">Caption</span>
                    <input
                      value={eCaption}
                      maxLength={120}
                      onChange={(event) => setECaption(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Date</span>
                    <input
                      value={eDate}
                      maxLength={60}
                      onChange={(event) => setEDate(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">People</span>
                    <input
                      value={ePeople}
                      maxLength={160}
                      onChange={(event) => setEPeople(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Memory or story</span>
                    <textarea
                      rows={3}
                      value={eMemory}
                      maxLength={1000}
                      onChange={(event) => setEMemory(event.target.value)}
                    />
                  </label>
                  <div className="creator-actions">
                    <button
                      type="button"
                      className="primary-button"
                      disabled={savingEntry}
                      onClick={() => void handleSaveEntry(selected.id)}
                    >
                      {savingEntry ? 'Saving...' : 'Save details'}
                    </button>
                    <button
                      type="button"
                      className="text-button"
                      disabled={savingEntry}
                      onClick={() => setEditingEntry(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={busyId === selected.id}
                  onClick={() => void handleRestore(selected.id)}
                >
                  {busyId === selected.id
                    ? 'Restoring locally…'
                    : selected.restored
                      ? 'Restore again'
                      : 'Restore photo'}
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={busyId === selected.id}
                  onClick={() => startEditEntry(selected)}
                >
                  Edit photo details
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={busyId === selected.id}
                  onClick={() => void handleDelete(selected.id)}
                >
                  Remove photo
                </button>
              </div>
              )}
              {selected.restored_note && (
                <p className="creator-note">{selected.restored_note}</p>
              )}
              <section className="creator-form" aria-label="Voice memory">
                <p className="eyebrow">Voice memory</p>
                <label className="field">
                  <span className="field-label">Voice memory text</span>
                  <textarea
                    rows={2}
                    value={voiceText}
                    maxLength={1000}
                    placeholder={
                      selected.memory ||
                      selected.caption ||
                      'Describe the memory to narrate'
                    }
                    onChange={(event) => setVoiceText(event.target.value)}
                  />
                </label>
                <div className="creator-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={voiceBusy}
                    onClick={() => void handleVoiceMemory(selected.id)}
                  >
                    {voiceBusy ? 'Making voice memory…' : 'Make synthetic voice memory'}
                  </button>
                </div>
                {selected.voice_ready && selected.voice_url && (
                  <div className="clean-compare">
                    <div>
                      <p className="field-label">
                        {selected.voice_label || 'Synthetic narration'}
                      </p>
                      <audio
                        className="mv-song-audio"
                        controls
                        src={selected.voice_url}
                        aria-label="Synthetic narration"
                      />
                      {selected.voice_note && (
                        <p className="creator-note">{selected.voice_note}</p>
                      )}
                    </div>
                  </div>
                )}
                <div aria-label="Living portrait">
                  <div className="creator-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={livingBusy}
                      onClick={() => void handleLivingPortrait(selected.id)}
                    >
                      {livingBusy ? 'Making living portrait…' : 'Make living portrait'}
                    </button>
                  </div>
                  {selected.living_ready && selected.living_url && (
                    <div className="clean-compare">
                      <div>
                        <p className="field-label">
                          {selected.living_label || 'AI-generated living portrait'}
                        </p>
                        {/\.gif(\?|$)/i.test(selected.living_url) ? (
                          <img
                            className="mv-render-media"
                            src={selected.living_url}
                            alt={selected.living_label || 'Living portrait'}
                          />
                        ) : (
                          <video
                            className="mv-render-media"
                            controls
                            loop
                            muted
                            autoPlay
                            playsInline
                            src={selected.living_url}
                          />
                        )}
                        <a
                          className="secondary-button"
                          href={selected.living_url}
                          download
                        >
                          Download living portrait
                        </a>
                        {selected.living_note && (
                          <p className="creator-note">{selected.living_note}</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            </div>
          ) : (
            <p className="field-hint">Add or pick a photo to restore it.</p>
          )}
          <div className="mv-board-actions archive-export-actions">
            <a
              className="primary-button"
              href={archiveSlideshowUrl('html')}
              download="family-archive.html"
            >
              Export slideshow HTML
            </a>
            <a
              className="secondary-button"
              href={archiveSlideshowUrl('pdf')}
              download="family-archive.pdf"
            >
              Export slideshow PDF
            </a>
            <a
              className="secondary-button"
              href={archiveJsonUrl()}
              download="family-archive.json"
            >
              Export archive JSON
            </a>
            <a
              className="secondary-button"
              href={archiveCsvUrl()}
              download="family-archive.csv"
            >
              Export archive CSV
            </a>
          </div>
          <p className="field-hint">
            Voice memories recorded in your own voice live in Memoir Studio; this archive keeps
            real photos and written memories.
          </p>
        </section>
      </div>

      {selected && (
        <section className="mv-board" aria-label="Archive preview">
          <div className="mv-board-head">
            <div>
              <p className="eyebrow">Step 3 · Photo preview</p>
              <h2>{selected.title}</h2>
            </div>
          </div>
          {selected.restored ? (
            <div className="archive-compare">
              <figure>
                <figcaption className="field-label">
                  Restored · {selected.restored_mode_title} · {selected.restored_label}
                </figcaption>
                <img
                  src={selected.restored_url}
                  alt={`Restored photo: ${selected.title}`}
                />
              </figure>
              <figure>
                <figcaption className="field-label">Original (preserved untouched)</figcaption>
                <img src={selected.original_url} alt={`Original photo: ${selected.title}`} />
              </figure>
            </div>
          ) : (
            <figure className="archive-single">
              <figcaption className="field-label">Original (preserved untouched)</figcaption>
              <img src={selected.original_url} alt={`Original photo: ${selected.title}`} />
            </figure>
          )}
        </section>
      )}
    </div>
  );
}
