import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  attachCampaignSound,
  campaignProjects,
  clearCampaignSound,
  createCampaignProject,
  deleteCampaignProject,
  generateCampaignCopy,
  scanCampaignProject,
  updateCampaignProject,
  type CampaignProject,
} from '../../api/campaign';
import { soundClips, type SoundClip } from '../../api/sound';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

const TONES = [
  ['warm', 'Warm'],
  ['bold', 'Bold'],
  ['playful', 'Playful'],
  ['premium', 'Premium'],
  ['plain', 'Plain'],
];
const CHANNELS = [
  ['social', 'Social post'],
  ['email', 'Email'],
  ['landing', 'Landing page'],
  ['video', 'Short video script'],
];

export function CampaignStudio() {
  const [projects, setProjects] = useState<CampaignProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [product, setProduct] = useState('');
  const [audience, setAudience] = useState('');
  const [keyMessage, setKeyMessage] = useState('');
  const [tone, setTone] = useState('warm');
  const [channels, setChannels] = useState<string[]>(['social']);
  const [creating, setCreating] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState(false);
  const [cTitle, setCTitle] = useState('');
  const [cProduct, setCProduct] = useState('');
  const [cAudience, setCAudience] = useState('');
  const [cKeyMessage, setCKeyMessage] = useState('');
  const [cTone, setCTone] = useState('warm');
  const [cChannels, setCChannels] = useState<string[]>(['social']);
  const [savingCampaign, setSavingCampaign] = useState(false);
  const [copiedCopy, setCopiedCopy] = useState(false);
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [scanReplace, setScanReplace] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [soundList, setSoundList] = useState<SoundClip[]>([]);
  const [soundChoice, setSoundChoice] = useState('');
  const [soundBusy, setSoundBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([campaignProjects(), soundClips().catch(() => ({ clips: [] as SoundClip[] }))])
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
  useEffect(() => {
    setCopiedCopy(false);
  }, [selected?.id, selected?.variants, selected?.title, selected?.product]);
  useEffect(() => {
    setSoundChoice(selected?.sound_id ?? '');
  }, [selected?.id, selected?.sound_id]);

  async function handleAttachSound() {
    if (!selected || soundBusy || !soundChoice) return;
    setSoundBusy('attach');
    setError(null);
    try {
      replaceProject(await attachCampaignSound(selected.id, soundChoice));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSoundBusy(null);
    }
  }

  async function handleClearSound() {
    if (!selected || soundBusy) return;
    setSoundBusy('clear');
    setError(null);
    try {
      replaceProject(await clearCampaignSound(selected.id));
      setSoundChoice('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSoundBusy(null);
    }
  }

  function buildCampaignText(): string {
    if (!selected) return '';
    const lines = [
      `${selected.title} - campaign copy`,
      `Product: ${selected.product}${selected.audience ? ` | Audience: ${selected.audience}` : ''}${selected.tone_title ? ` | Tone: ${selected.tone_title}` : ''}`,
    ];
    if (selected.key_message.trim()) lines.push(`Key message: ${selected.key_message.trim()}`);
    if (selected.variants.length === 0) {
      lines.push('', 'No copy drafts yet.');
      return lines.join('\n');
    }
    selected.variants.forEach((variant) => {
      lines.push('', `## ${variant.channel_title}`);
      if (variant.headline.trim()) lines.push(variant.headline.trim());
      if (variant.body.trim()) lines.push(variant.body.trim());
      if (variant.cta.trim()) lines.push(`CTA: ${variant.cta.trim()}`);
    });
    return lines.join('\n');
  }

  async function handleCopyCampaign() {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(buildCampaignText());
      setCopiedCopy(true);
    } catch {
      setError('Could not copy the campaign copy to the clipboard.');
    }
  }

  function replaceProject(updated: CampaignProject) {
    setProjects((previous) =>
      previous.map((project) => (project.id === updated.id ? updated : project)),
    );
  }

  function toggleChannel(id: string) {
    setChannels((previous) =>
      previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id],
    );
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim() || !product.trim() || creating || channels.length === 0) return;
    setCreating(true);
    setError(null);
    try {
      const project = await createCampaignProject({
        title: title.trim(),
        product: product.trim(),
        audience,
        keyMessage,
        tone,
        channels,
      });
      setProjects((previous) => [project, ...previous]);
      setSelectedId(project.id);
      setTitle('');
      setProduct('');
      setAudience('');
      setKeyMessage('');
      setChannels(['social']);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  function startEditCampaign() {
    if (!selected) return;
    setEditingCampaign(true);
    setCTitle(selected.title);
    setCProduct(selected.product);
    setCAudience(selected.audience);
    setCKeyMessage(selected.key_message);
    setCTone(selected.tone);
    setCChannels(selected.channels.length > 0 ? selected.channels : ['social']);
  }

  function toggleCChannel(id: string) {
    setCChannels((previous) =>
      previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id],
    );
  }

  async function handleSaveCampaign() {
    if (!selected || savingCampaign) return;
    if (!cTitle.trim() || !cProduct.trim() || cChannels.length === 0) return;
    setSavingCampaign(true);
    setError(null);
    try {
      const updated = await updateCampaignProject(selected.id, {
        title: cTitle.trim(),
        product: cProduct.trim(),
        audience: cAudience,
        keyMessage: cKeyMessage,
        tone: cTone,
        channels: cChannels,
      });
      replaceProject(updated);
      setEditingCampaign(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingCampaign(false);
    }
  }

  async function handleDelete(projectId: string) {
    setError(null);
    try {
      await deleteCampaignProject(projectId);
      const remaining = projects.filter((project) => project.id !== projectId);
      setProjects(remaining);
      if (selectedId === projectId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleScan() {
    if (!selected || !scanFile || scanning) return;
    setScanning(true);
    setError(null);
    try {
      const updated = await scanCampaignProject(selected.id, scanFile, scanReplace);
      replaceProject(updated);
      setScanFile(null);
      setScanReplace(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setScanning(false);
    }
  }

  async function handleGenerate() {
    if (!selected || generating) return;
    setGenerating(true);
    setError(null);
    try {
      replaceProject(await generateCampaignCopy(selected.id));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="studio-page mv-studio">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Campaign / Ad Studio</p>
          <h1>Draft campaign copy from a short brief</h1>
          <p className="studio-lede">
            Describe the product, audience, key message, tone and channels, then generate local
            template-based copy drafts and export an HTML or JSON campaign pack. The drafts come
            from built-in templates, not an LLM — review before publishing.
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
      {loading && <p className="field-hint">Opening Campaign Studio…</p>}

      <div className="creator-grid mv-grid">
        <section className="creator-card" aria-label="New campaign brief">
          <p className="eyebrow">Step 1</p>
          <h2>Write the brief</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Campaign title</span>
              <input
                value={title}
                maxLength={120}
                placeholder="e.g. Spring launch"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Product or brand</span>
              <input
                value={product}
                maxLength={120}
                placeholder="e.g. Lantern Notes"
                onChange={(event) => setProduct(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Audience</span>
              <input
                value={audience}
                maxLength={160}
                placeholder="e.g. busy families"
                onChange={(event) => setAudience(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Key message</span>
              <textarea
                rows={2}
                value={keyMessage}
                maxLength={300}
                placeholder="e.g. a calmer way to plan the week"
                onChange={(event) => setKeyMessage(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Tone</span>
              <select value={tone} onChange={(event) => setTone(event.target.value)}>
                {TONES.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="field">
              <legend className="field-label">Channels</legend>
              <div className="tt-npc-picker">
                {CHANNELS.map(([id, label]) => (
                  <label key={id} className="tt-npc-check">
                    <input
                      type="checkbox"
                      checked={channels.includes(id)}
                      onChange={() => toggleChannel(id)}
                    />
                    <span>
                      <strong>{label}</strong>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="creator-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={creating || !title.trim() || !product.trim() || channels.length === 0}
              >
                {creating ? 'Saving locally…' : 'Create campaign brief'}
              </button>
            </div>
          </form>
          <p className="eyebrow mv-list-label">Campaigns</p>
          {projects.length === 0 && !loading ? (
            <p className="field-hint">No campaigns yet.</p>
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
                      {project.product} · {project.tone_title} · {project.channels.length} channel(s)
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selected && (
            <button type="button" className="text-button" onClick={() => void handleDelete(selected.id)}>
              Delete this campaign
            </button>
          )}
        </section>

        <section className="creator-card" aria-label="Campaign actions">
          <p className="eyebrow">Step 2</p>
          <h2>Generate drafts and export</h2>
          {selected ? (
            <>
              <div className="clean-result">
                <strong>{selected.title}</strong>
                <p className="field-hint">
                  {selected.product} · {selected.tone_title}
                  {selected.audience ? ` · ${selected.audience}` : ''}
                </p>
                {selected.key_message && <p className="mv-scene-lyrics">{selected.key_message}</p>}
              </div>
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={generating}
                  onClick={() => void handleGenerate()}
                >
                  {generating ? 'Drafting locally…' : 'Generate copy drafts'}
                </button>
                <a className="secondary-button" href={selected.export_url} download>
                  Download HTML pack
                </a>
                <a className="secondary-button" href={selected.json_url} download>
                  Download JSON
                </a>
                <a
                  className="secondary-button"
                  href={selected.json_url.replace('format=json', 'format=pdf')}
                  download
                >
                  Download PDF pack
                </a>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void handleCopyCampaign()}
                >
                  {copiedCopy ? 'Campaign copy copied' : 'Copy campaign copy'}
                </button>
                <a className="text-button" href={selected.page_url} target="_blank" rel="noreferrer">
                  Open campaign page
                </a>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={editingCampaign}
                  onClick={startEditCampaign}
                >
                  Edit campaign
                </button>
              </div>
              {editingCampaign && (
                <div className="creator-form">
                  <label className="field">
                    <span className="field-label">Campaign title</span>
                    <input
                      value={cTitle}
                      maxLength={120}
                      onChange={(event) => setCTitle(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Product or brand</span>
                    <input
                      value={cProduct}
                      maxLength={120}
                      onChange={(event) => setCProduct(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Audience</span>
                    <input
                      value={cAudience}
                      maxLength={160}
                      onChange={(event) => setCAudience(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Key message</span>
                    <input
                      value={cKeyMessage}
                      maxLength={300}
                      onChange={(event) => setCKeyMessage(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Tone</span>
                    <select value={cTone} onChange={(event) => setCTone(event.target.value)}>
                      {TONES.map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <fieldset className="field">
                    <legend className="field-label">Channels</legend>
                    <div className="tt-npc-picker">
                      {CHANNELS.map(([id, label]) => (
                        <label key={id} className="tt-npc-check">
                          <input
                            type="checkbox"
                            checked={cChannels.includes(id)}
                            onChange={() => toggleCChannel(id)}
                          />
                          <span>
                            <strong>{label}</strong>
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <p className="field-hint">
                    Brief changes apply to the next Generate copy drafts run; existing drafts stay
                    until regenerated.
                  </p>
                  <div className="creator-actions">
                    <button
                      type="button"
                      className="primary-button"
                      disabled={
                        savingCampaign ||
                        !cTitle.trim() ||
                        !cProduct.trim() ||
                        cChannels.length === 0
                      }
                      onClick={() => void handleSaveCampaign()}
                    >
                      {savingCampaign ? 'Saving...' : 'Save campaign'}
                    </button>
                    <button
                      type="button"
                      className="text-button"
                      disabled={savingCampaign}
                      onClick={() => setEditingCampaign(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
              <div className="creator-form">
                <h3>Scan a document into the brief</h3>
                <label className="field">
                  <span className="field-label">Campaign brief document</span>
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
                  Replace the existing key message with scanned text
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
                  <div className="clean-result" aria-label="Campaign scan preview">
                    <p className="field-hint">
                      Scanned {selected.scan.filename}: {selected.scan.chars} chars -{' '}
                      {selected.scan.words} words.{' '}
                      {selected.scan.updated_key_message
                        ? 'Updated the key message.'
                        : 'Kept the existing key message.'}{' '}
                      {selected.scan.note}
                    </p>
                    <pre className="scan-text">{selected.scan.text.slice(0, 600)}</pre>
                  </div>
                )}
              </div>
              <div className="creator-form" role="region" aria-label="Campaign sound">
                <h3>Campaign sound</h3>
                <p className="field-hint">
                  Attach a local Sound clip as a stinger or backing track.
                </p>
                <label className="field">
                  <span className="field-label">Sound clip</span>
                  <select
                    aria-label="Campaign sound clip"
                    value={soundChoice}
                    onChange={(event) => setSoundChoice(event.target.value)}
                  >
                    <option value="">No sound</option>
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
                    disabled={soundBusy !== null || !soundChoice}
                    onClick={() => void handleAttachSound()}
                  >
                    {soundBusy === 'attach' ? 'Attaching...' : 'Attach sound'}
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    disabled={
                      soundBusy !== null ||
                      !(selected.sound_audio_url || selected.sound)
                    }
                    onClick={() => void handleClearSound()}
                  >
                    {soundBusy === 'clear' ? 'Clearing...' : 'Clear sound'}
                  </button>
                </div>
                {selected.sound_audio_url && (
                  <div className="clean-result" aria-label="Campaign sound player">
                    <span className="field-label">
                      {selected.sound_title || selected.sound?.title || 'Campaign sound'}
                    </span>
                    <audio
                      controls
                      src={selected.sound_audio_url}
                      aria-label="Campaign sound"
                    />
                    {selected.sound?.note && (
                      <p className="field-hint">{selected.sound.note}</p>
                    )}
                  </div>
                )}
              </div>
              <p className="creator-note">{selected.note}</p>
            </>
          ) : (
            <p className="field-hint">Create or pick a campaign first.</p>
          )}
        </section>
      </div>

      {selected && (
        <section className="mv-board" aria-label="Campaign copy drafts">
          <div className="mv-board-head">
            <div>
              <p className="eyebrow">Step 3 · Copy drafts</p>
              <h2>{selected.title}</h2>
              <p className="field-hint">
                {selected.variants.length} variant(s) · {selected.label} · template-based, not an LLM
              </p>
            </div>
          </div>
          {selected.variants.length === 0 ? (
            <p className="field-hint">No copy drafts yet. Click Generate copy drafts.</p>
          ) : (
            <div className="mv-scene-grid">
              {selected.variants.map((variant) => (
                <article key={variant.id} className="clean-result ad-cue">
                  <div className="mv-scene-head">
                    <strong>{variant.channel_title}</strong>
                    <span className="imagine-badge">{variant.label}</span>
                  </div>
                  <h3>{variant.headline}</h3>
                  <p className="mv-scene-lyrics">{variant.body}</p>
                  <p className="field-hint">CTA: {variant.cta}</p>
                  <p className="field-hint">{variant.note}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
