import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addVenueSpot,
  attachVenueAmbience,
  clearVenueAmbience,
  createVenueProject,
  deleteVenueProject,
  deleteVenueSpot,
  generateVenueSpotImage,
  renderVenueSpotNarration,
  scanVenueProject,
  updateVenueProject,
  updateVenueSpot,
  venueProjects,
  type VenueProject,
  type VenueSpot,
} from '../../api/venue';
import { soundClips, type SoundClip } from '../../api/sound';
import { useLocalVoices } from '../../state/useLocalVoices';
import { CaptureTourPanel } from '../tools/CaptureTourPanel';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

const STYLES = [
  ['cinematic', 'Cinematic'],
  ['watercolor', 'Watercolor'],
  ['neon', 'Neon'],
  ['poster', 'Poster'],
  ['portrait', 'Portrait'],
];

export function VenueStudio() {
  const { voices, voiceId, setVoiceId } = useLocalVoices();
  const [projects, setProjects] = useState<VenueProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [place, setPlace] = useState('');
  const [intro, setIntro] = useState('');
  const [accessNote, setAccessNote] = useState('');
  const [style, setStyle] = useState('cinematic');
  const [creating, setCreating] = useState(false);
  const [editingProject, setEditingProject] = useState(false);
  const [eTitle, setETitle] = useState('');
  const [ePlace, setEPlace] = useState('');
  const [eIntro, setEIntro] = useState('');
  const [eAccess, setEAccess] = useState('');
  const [eStyle, setEStyle] = useState('cinematic');
  const [savingProject, setSavingProject] = useState(false);
  const [editingSpotId, setEditingSpotId] = useState<string | null>(null);
  const [sEditTitle, setSEditTitle] = useState('');
  const [sEditCaption, setSEditCaption] = useState('');
  const [sEditPrompt, setSEditPrompt] = useState('');
  const [savingSpot, setSavingSpot] = useState(false);
  const [sTitle, setSTitle] = useState('');
  const [sCaption, setSCaption] = useState('');
  const [sPrompt, setSPrompt] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [spotFilter, setSpotFilter] = useState('');
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [scanReplace, setScanReplace] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [soundList, setSoundList] = useState<SoundClip[]>([]);
  const [ambienceChoice, setAmbienceChoice] = useState('');
  const [ambienceBusy, setAmbienceBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([venueProjects(), soundClips().catch(() => ({ clips: [] as SoundClip[] }))])
      .then(([data, soundData]) => {
        if (cancelled) return;
        setProjects(data.projects);
        setSoundList(soundData.clips);
        setSelectedId((current) => current ?? data.projects[0]?.id ?? null);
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
    () => projects.find((project) => project.id === selectedId) ?? null,
    [projects, selectedId],
  );
  const filteredSpots = useMemo(() => {
    if (!selected) return [];
    const query = spotFilter.trim().toLowerCase();
    if (!query) return selected.spots;
    return selected.spots.filter((spot) =>
      [spot.title, spot.caption, spot.prompt].join(' ').toLowerCase().includes(query),
    );
  }, [selected, spotFilter]);
  useEffect(() => {
    setSpotFilter('');
  }, [selectedId]);

  function replaceProject(updated: VenueProject) {
    setProjects((previous) =>
      previous.map((project) => (project.id === updated.id ? updated : project)),
    );
  }

  useEffect(() => {
    setAmbienceChoice(selected?.ambience_sound_id ?? '');
  }, [selected?.id, selected?.ambience_sound_id]);

  async function handleAttachAmbience() {
    if (!selected || ambienceBusy || !ambienceChoice) return;
    setAmbienceBusy('attach');
    setError(null);
    try {
      replaceProject(await attachVenueAmbience(selected.id, ambienceChoice));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAmbienceBusy(null);
    }
  }

  async function handleClearAmbience() {
    if (!selected || ambienceBusy) return;
    setAmbienceBusy('clear');
    setError(null);
    try {
      replaceProject(await clearVenueAmbience(selected.id));
      setAmbienceChoice('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAmbienceBusy(null);
    }
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim() || creating) return;
    setCreating(true);
    setError(null);
    try {
      const project = await createVenueProject({
        title: title.trim(),
        place,
        intro,
        accessNote,
        style,
      });
      setProjects((previous) => [project, ...previous]);
      setSelectedId(project.id);
      setTitle('');
      setPlace('');
      setIntro('');
      setAccessNote('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteProject(projectId: string) {
    setError(null);
    try {
      await deleteVenueProject(projectId);
      const remaining = projects.filter((project) => project.id !== projectId);
      setProjects(remaining);
      if (selectedId === projectId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  function startEditProject() {
    if (!selected) return;
    setEditingProject(true);
    setETitle(selected.title);
    setEPlace(selected.place);
    setEIntro(selected.intro);
    setEAccess(selected.access_note);
    setEStyle(selected.style);
  }

  async function handleSaveProject() {
    if (!selected || savingProject) return;
    if (!eTitle.trim()) return;
    setSavingProject(true);
    setError(null);
    try {
      const updated = await updateVenueProject(selected.id, {
        title: eTitle.trim(),
        place: ePlace,
        intro: eIntro,
        accessNote: eAccess,
        style: eStyle,
      });
      replaceProject(updated);
      setEditingProject(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingProject(false);
    }
  }

  async function handleScan() {
    if (!selected || !scanFile || scanning) return;
    setScanning(true);
    setError(null);
    try {
      const updated = await scanVenueProject(selected.id, scanFile, scanReplace);
      replaceProject(updated);
      setScanFile(null);
      setScanReplace(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setScanning(false);
    }
  }

  async function handleAddSpot(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || adding || !sTitle.trim()) return;
    setAdding(true);
    setError(null);
    try {
      const spot = await addVenueSpot(selected.id, {
        title: sTitle.trim(),
        caption: sCaption,
        prompt: sPrompt,
      });
      replaceProject({ ...selected, spots: [...selected.spots, spot] });
      setSTitle('');
      setSCaption('');
      setSPrompt('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAdding(false);
    }
  }

  function startEditSpot(spot: VenueSpot) {
    setEditingSpotId(spot.id);
    setSEditTitle(spot.title);
    setSEditCaption(spot.caption);
    setSEditPrompt(spot.prompt);
  }

  async function handleSaveSpot(spotId: string) {
    if (!selected || savingSpot) return;
    if (!sEditTitle.trim() || !sEditPrompt.trim()) return;
    setSavingSpot(true);
    setError(null);
    try {
      const updated = await updateVenueSpot(selected.id, spotId, {
        title: sEditTitle.trim(),
        caption: sEditCaption,
        prompt: sEditPrompt.trim(),
      });
      replaceProject({
        ...selected,
        spots: selected.spots.map((item) => (item.id === spotId ? updated : item)),
      });
      setEditingSpotId(null);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingSpot(false);
    }
  }

  async function handleGenerate(spotId: string) {
    if (!selected || busy) return;
    setBusy(spotId);
    setError(null);
    try {
      const spot = await generateVenueSpotImage(selected.id, spotId);
      replaceProject({
        ...selected,
        spots: selected.spots.map((item) => (item.id === spotId ? spot : item)),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  async function handleNarration(spotId: string) {
    if (!selected || busy) return;
    setBusy(spotId);
    setError(null);
    try {
      const spot = await renderVenueSpotNarration(selected.id, spotId, voiceId);
      replaceProject({
        ...selected,
        spots: selected.spots.map((item) => (item.id === spotId ? spot : item)),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  async function handleDeleteSpot(spotId: string) {
    if (!selected || busy) return;
    setBusy(spotId);
    setError(null);
    try {
      await deleteVenueSpot(selected.id, spotId);
      replaceProject({
        ...selected,
        spots: selected.spots
          .filter((item) => item.id !== spotId)
          .map((item, index) => ({ ...item, order: index + 1 })),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="studio-page mv-studio">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Immersive Venue / Space Studio</p>
          <h1>Build a guided venue walkthrough</h1>
          <p className="studio-lede">
            Add ordered spots with captions and local spot images, include an access note and
            export a self-contained HTML walkthrough with Previous/Next navigation and an
            accessible text version. True 360 capture and a VR viewer are not applied yet.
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
      {loading && <p className="field-hint">Opening Venue Studio…</p>}

      <div className="creator-grid mv-grid">
        <section className="creator-card" aria-label="New venue">
          <p className="eyebrow">Step 1</p>
          <h2>Create a venue</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Venue title</span>
              <input
                value={title}
                maxLength={120}
                placeholder="e.g. Lantern Hall"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Place</span>
              <input
                value={place}
                maxLength={160}
                placeholder="e.g. Ground floor gallery"
                onChange={(event) => setPlace(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Short intro</span>
              <textarea rows={2} value={intro} maxLength={1200} onChange={(event) => setIntro(event.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Access note (text alternative)</span>
              <textarea
                rows={2}
                value={accessNote}
                maxLength={1200}
                placeholder="e.g. Step-free entrance on the east side."
                onChange={(event) => setAccessNote(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Image style</span>
              <select value={style} onChange={(event) => setStyle(event.target.value)}>
                {STYLES.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <div className="creator-actions">
              <button type="submit" className="primary-button" disabled={creating || !title.trim()}>
                {creating ? 'Creating locally…' : 'Create venue'}
              </button>
            </div>
          </form>
          <p className="eyebrow mv-list-label">Venues</p>
          {projects.length === 0 && !loading ? (
            <p className="field-hint">No venues yet.</p>
          ) : (
            <ul className="mv-project-list">
              {projects.map((project) => (
                <li key={project.id}>
                  <button
                    type="button"
                    className={`mv-project-item ${project.id === selectedId ? 'is-active' : ''}`.trim()}
                    onClick={() => setSelectedId(project.id)}
                  >
                    <strong>{project.title}</strong>
                    <span>
                      {project.place || 'No place'} · {project.spots.length} spot(s)
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selected && (
            <button type="button" className="text-button" onClick={() => void handleDeleteProject(selected.id)}>
              Delete this venue
            </button>
          )}
        </section>

        <section className="creator-card" aria-label="Add venue spot">
          <p className="eyebrow">Step 2</p>
          <h2>Add a spot</h2>
          {selected ? (
            <form className="creator-form" onSubmit={(event) => void handleAddSpot(event)}>
              <label className="field">
                <span className="field-label">Spot title</span>
                <input value={sTitle} maxLength={120} onChange={(event) => setSTitle(event.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Caption</span>
                <textarea rows={2} value={sCaption} maxLength={600} onChange={(event) => setSCaption(event.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Image prompt</span>
                <textarea rows={2} value={sPrompt} maxLength={400} onChange={(event) => setSPrompt(event.target.value)} />
              </label>
              <div className="creator-actions">
                <button type="submit" className="secondary-button" disabled={adding || !sTitle.trim()}>
                  {adding ? 'Adding…' : 'Add spot'}
                </button>
              </div>
            </form>
          ) : (
            <p className="field-hint">Create or pick a venue first.</p>
          )}
          {selected && (
            <div className="creator-form">
              <h3>Scan a document</h3>
              <label className="field">
                <span className="field-label">Venue document</span>
                <input
                  type="file"
                  accept=".txt,.md,.csv,.docx,.pdf,image/*,text/plain,text/markdown,text/csv"
                  disabled={scanning}
                  onChange={(event) => setScanFile(event.target.files?.[0] ?? null)}
                />
                {scanFile && <span className="field-hint">{scanFile.name}</span>}
              </label>
              <label className="field-hint">
                <input
                  type="checkbox"
                  checked={scanReplace}
                  onChange={(event) => setScanReplace(event.target.checked)}
                />{' '}
                Replace the existing intro with scanned text
              </label>
              <div className="creator-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={scanning || !scanFile}
                  onClick={() => void handleScan()}
                >
                  {scanning ? 'Scanning document...' : 'Scan document'}
                </button>
              </div>
              {selected.scan && (
                <div className="clean-result" aria-label="Venue scan preview">
                  <p className="field-hint">
                    Scanned {selected.scan.filename}: {selected.scan.chars} chars -{' '}
                    {selected.scan.words} words. {selected.scan.note}
                  </p>
                  <pre className="scan-text">{selected.scan.text.slice(0, 600)}</pre>
                </div>
              )}
            </div>
          )}
          {selected && <p className="creator-note">{selected.note}</p>}
        </section>
      </div>

      {selected && (
        <section className="mv-board" aria-label="Venue spots">
          <div className="mv-board-head">
            <div>
              <p className="eyebrow">Step 3 · Spots</p>
              <h2>{selected.title}</h2>
              <p className="field-hint">
                {selected.place || 'No place'} · {selected.spots.length} spot(s) · {selected.label}
              </p>
            </div>
            <div className="mv-board-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={editingProject}
                onClick={startEditProject}
              >
                Edit venue
              </button>
              <a className="primary-button" href={selected.export_url} download={`${selected.id}-venue.html`}>
                Download walkthrough HTML
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=pdf')}
                download={`${selected.id}-venue-guide.pdf`}
              >
                Download guide PDF
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=json')}
                download={`${selected.id}-venue.json`}
              >
                Download guide JSON
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=csv')}
                download={`${selected.id}-spots.csv`}
              >
                Download spots CSV
              </a>
              <a className="secondary-button" href={selected.page_url} target="_blank" rel="noreferrer">
                Open walkthrough page
              </a>
            </div>
          </div>
          <div className="creator-form" role="region" aria-label="Venue ambience">
            <h3>Venue ambience</h3>
            <p className="field-hint">
              Attach a local Sound clip as the venue ambience track.
            </p>
            <label className="field" style={{ maxWidth: 360 }}>
              <span className="field-label">Sound clip</span>
              <select
                aria-label="Venue ambience clip"
                value={ambienceChoice}
                onChange={(event) => setAmbienceChoice(event.target.value)}
              >
                <option value="">No ambience</option>
                {soundList.map((clip) => (
                  <option key={clip.id} value={clip.id}>
                    {clip.title} ({clip.duration}s)
                  </option>
                ))}
              </select>
            </label>
            <div className="creator-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={ambienceBusy !== null || !ambienceChoice}
                onClick={() => void handleAttachAmbience()}
              >
                {ambienceBusy === 'attach' ? 'Attaching...' : 'Attach ambience'}
              </button>
              <button
                type="button"
                className="text-button"
                disabled={
                  ambienceBusy !== null ||
                  !(selected.ambience_audio_url || selected.ambience)
                }
                onClick={() => void handleClearAmbience()}
              >
                {ambienceBusy === 'clear' ? 'Clearing...' : 'Clear ambience'}
              </button>
            </div>
            {selected.ambience_audio_url && (
              <div className="clean-result" aria-label="Venue ambience player">
                <span className="field-label">
                  {selected.ambience_title || selected.ambience?.title || 'Venue ambience'}
                </span>
                <audio
                  controls
                  src={selected.ambience_audio_url}
                  aria-label="Venue ambience"
                />
                {selected.ambience?.note && (
                  <p className="field-hint">{selected.ambience.note}</p>
                )}
              </div>
            )}
          </div>
          {editingProject && (
            <div className="creator-form">
              <label className="field">
                <span className="field-label">Venue title</span>
                <input
                  value={eTitle}
                  maxLength={120}
                  onChange={(event) => setETitle(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Place</span>
                <input
                  value={ePlace}
                  maxLength={160}
                  onChange={(event) => setEPlace(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Short intro</span>
                <textarea
                  rows={2}
                  value={eIntro}
                  maxLength={1200}
                  onChange={(event) => setEIntro(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Access note (text alternative)</span>
                <textarea
                  rows={2}
                  value={eAccess}
                  maxLength={1200}
                  onChange={(event) => setEAccess(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Image style</span>
                <select value={eStyle} onChange={(event) => setEStyle(event.target.value)}>
                  {STYLES.map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={savingProject || !eTitle.trim()}
                  onClick={() => void handleSaveProject()}
                >
                  {savingProject ? 'Saving...' : 'Save venue'}
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={savingProject}
                  onClick={() => setEditingProject(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          <label className="field" style={{ maxWidth: 320 }}>
            <span className="field-label">Narration voice (local TTS)</span>
            <select value={voiceId} onChange={(event) => setVoiceId(event.target.value)}>
              {voices.length === 0 ? (
                <option value="default">Default voice</option>
              ) : (
                voices.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.name}
                  </option>
                ))
              )}
            </select>
          </label>
          {selected.spots.length > 0 && (
            <label className="field" style={{ maxWidth: 320 }}>
              <span className="field-label">Filter spots</span>
              <input
                type="search"
                value={spotFilter}
                placeholder="Title, caption or prompt"
                onChange={(event) => setSpotFilter(event.target.value)}
              />
            </label>
          )}
          {selected.spots.length === 0 ? (
            <p className="field-hint">No spots yet. Add the first stop above.</p>
          ) : filteredSpots.length === 0 ? (
            <p className="field-hint">No spots match this filter.</p>
          ) : (
            <div className="mv-scene-grid">
              {filteredSpots.map((spot) => (
                <article key={spot.id} className="mv-scene-card" data-spot={spot.id}>
                  <div className="mv-scene-frame">
                    {spot.image_url ? (
                      <img src={spot.image_url} alt={`Spot image: ${spot.title}`} loading="lazy" />
                    ) : (
                      <span className="mv-scene-placeholder">No spot image yet</span>
                    )}
                    <span className="mv-scene-index">Spot {spot.order}</span>
                  </div>
                  <div className="mv-scene-body">
                    <div className="mv-scene-head">
                      <strong>{spot.title}</strong>
                      {spot.image_url && (
                        <span className="imagine-badge">
                          {spot.image_generator === 'worker-model' ? 'Local image model' : 'Local demo'}
                        </span>
                      )}
                    </div>
                    {editingSpotId === spot.id ? (
                      <div className="creator-form">
                        <label className="field">
                          <span className="field-label">Spot title</span>
                          <input
                            value={sEditTitle}
                            maxLength={120}
                            onChange={(event) => setSEditTitle(event.target.value)}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Caption</span>
                          <textarea
                            rows={2}
                            value={sEditCaption}
                            maxLength={600}
                            onChange={(event) => setSEditCaption(event.target.value)}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Image prompt</span>
                          <textarea
                            rows={2}
                            value={sEditPrompt}
                            maxLength={400}
                            onChange={(event) => setSEditPrompt(event.target.value)}
                          />
                        </label>
                        <p className="field-hint">
                          Changing the title or caption removes the old local narration audio; generate
                          it again after saving.
                        </p>
                        <div className="creator-actions">
                          <button
                            type="button"
                            className="primary-button"
                            disabled={savingSpot || !sEditTitle.trim() || !sEditPrompt.trim()}
                            onClick={() => void handleSaveSpot(spot.id)}
                          >
                            {savingSpot ? 'Saving...' : 'Save spot'}
                          </button>
                          <button
                            type="button"
                            className="text-button"
                            disabled={savingSpot}
                            onClick={() => setEditingSpotId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                    {spot.caption && <p className="mv-scene-lyrics">{spot.caption}</p>}
                    <p className="field-hint">{spot.prompt}</p>
                    <div className="mv-scene-actions">
                      <button
                        type="button"
                        className="primary-button"
                        disabled={busy !== null}
                        onClick={() => void handleGenerate(spot.id)}
                      >
                        {busy === spot.id ? 'Making image…' : spot.image_url ? 'Regenerate image' : 'Generate image'}
                      </button>
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={busy !== null}
                        onClick={() => void handleNarration(spot.id)}
                      >
                        {busy === spot.id ? 'Working…' : spot.narration_ready ? 'Regenerate narration' : 'Generate narration'}
                      </button>
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={busy !== null}
                        onClick={() => startEditSpot(spot)}
                      >
                        Edit spot
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        disabled={busy !== null}
                        onClick={() => void handleDeleteSpot(spot.id)}
                      >
                        Remove
                      </button>
                    </div>
                      </>
                    )}
                    {spot.narration_ready && (
                      <div className="clean-result">
                        <span className="field-label">{spot.narration_label} (local TTS)</span>
                        <audio
                          controls
                          src={spot.narration_url}
                          aria-label={`Narration: ${spot.title}`}
                        />
                        <p className="field-hint">
                          {spot.narration_duration_seconds}s · {spot.narration_note}
                        </p>
                        <a
                          className="text-button"
                          href={spot.narration_url}
                          download={`${selected.id}-${spot.id}-narration.wav`}
                        >
                          Download narration WAV
                        </a>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
      <details className="creator-card">
        <summary>Photo tour &amp; 3D capture helper</summary>
        <CaptureTourPanel />
      </details>
    </div>
  );
}
