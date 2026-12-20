import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addTabletopNote,
  createTabletopCampaign,
  deleteTabletopCampaign,
  deleteTabletopNote,
  rollTabletopDice,
  scribeTabletopCampaign,
  tabletopAmbience,
  tabletopCampaign,
  tabletopCampaigns,
  tabletopIllustrate,
  tabletopNpcs,
  tabletopTurn,
  updateTabletopCampaign,
  updateTabletopInventory,
  type TabletopCampaign,
  type TabletopNpcPreset,
} from '../../api/tabletop';
import { ScribeSummary } from './ScribeSummary';
import { triggerBlobDownload } from './utils';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function recapMarkdown(campaign: TabletopCampaign): string {
  const lines = [
    `# ${campaign.name} — session recap`,
    '',
    '## Cast',
    ...campaign.npcs.map((npc) => `- **${npc.name}** — ${npc.role}`),
    '',
    '## Inventory',
    ...(campaign.inventory.length > 0
      ? campaign.inventory.map((entry) => `- ${entry.item} × ${entry.quantity}${entry.note ? ` (${entry.note})` : ''}`)
      : ['- (empty)']),
    '',
    '## Session notes',
    ...(campaign.notes.length > 0
      ? campaign.notes.flatMap((note) => [`### ${note.title || 'Session note'}`, note.text, ''])
      : ['(no notes yet)']),
    '',
    '## Log',
    ...campaign.log.map((entry) =>
      entry.type === 'roll'
        ? `- ${entry.at} — ${entry.label ? `${entry.label}: ` : ''}${entry.notation} → ${entry.total}`
        : entry.type === 'inventory'
          ? `- ${entry.at} — ${entry.action} ${entry.quantity} × ${entry.item}`
          : entry.type === 'gm'
            ? `- ${entry.at} — GM (${entry.npc_name || 'NPC'}): ${entry.action || ''} -> ${entry.text || ''}`
            : `- ${entry.at} — note: ${entry.title || 'session note'}`,
    ),
    '',
  ];
  return lines.join('\n');
}

export function TabletopStudio() {
  const [presets, setPresets] = useState<TabletopNpcPreset[]>([]);
  const [campaigns, setCampaigns] = useState<TabletopCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [chosenNpcs, setChosenNpcs] = useState<string[]>(['innkeeper']);
  const [creating, setCreating] = useState(false);

  const [notation, setNotation] = useState('d20');
  const [rollLabel, setRollLabel] = useState('');
  const [rolling, setRolling] = useState(false);
  const [lastRoll, setLastRoll] = useState<string | null>(null);

  const [invAction, setInvAction] = useState<'add' | 'remove'>('add');
  const [invItem, setInvItem] = useState('');
  const [invQty, setInvQty] = useState(1);
  const [invBusy, setInvBusy] = useState(false);

  const [noteTitle, setNoteTitle] = useState('');
  const [noteText, setNoteText] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState(false);
  const [eCampaignName, setECampaignName] = useState('');
  const [savingCampaign, setSavingCampaign] = useState(false);
  const [copiedRecap, setCopiedRecap] = useState(false);
  const [gmAction, setGmAction] = useState('');
  const [gmNpcId, setGmNpcId] = useState('');
  const [gmBusy, setGmBusy] = useState(false);
  const [lastGm, setLastGm] = useState<string | null>(null);

  const [artPrompt, setArtPrompt] = useState('');
  const [artKind, setArtKind] = useState<'scene' | 'portrait'>('scene');
  const [artNpc, setArtNpc] = useState('');
  const [artBusy, setArtBusy] = useState(false);
  const [ambiencePrompt, setAmbiencePrompt] = useState('');
  const [ambienceDuration, setAmbienceDuration] = useState(5);
  const [ambienceBusy, setAmbienceBusy] = useState(false);
  const [scribing, setScribing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([tabletopNpcs(), tabletopCampaigns()])
      .then(([npcData, campaignData]) => {
        if (cancelled) return;
        setPresets(npcData.npcs);
        setCampaigns(campaignData.campaigns);
        setSelectedId((current) => current ?? campaignData.campaigns[0]?.id ?? null);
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
    () => campaigns.find((campaign) => campaign.id === selectedId) ?? null,
    [campaigns, selectedId],
  );
  useEffect(() => {
    setCopiedRecap(false);
  }, [selectedId]);

  function replaceCampaign(updated: TabletopCampaign) {
    setCampaigns((previous) =>
      previous.map((campaign) => (campaign.id === updated.id ? updated : campaign)),
    );
  }

  async function refreshCampaign(campaignId: string) {
    const fresh = await tabletopCampaign(campaignId);
    replaceCampaign(fresh);
  }

  function toggleNpc(presetId: string) {
    setChosenNpcs((previous) =>
      previous.includes(presetId)
        ? previous.filter((id) => id !== presetId)
        : previous.length < 6
          ? [...previous, presetId]
          : previous,
    );
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    const cleaned = name.trim();
    if (!cleaned || creating) return;
    setCreating(true);
    setError(null);
    try {
      const campaign = await createTabletopCampaign({
        name: cleaned,
        npcs: chosenNpcs.length > 0 ? chosenNpcs : ['innkeeper'],
      });
      setCampaigns((previous) => [campaign, ...previous]);
      setSelectedId(campaign.id);
      setName('');
      setChosenNpcs(['innkeeper']);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  function handleDownloadRecap() {
    if (!selected) return;
    triggerBlobDownload(
      new Blob([recapMarkdown(selected)], { type: 'text/markdown;charset=utf-8' }),
      `${selected.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'campaign'}-recap.md`,
    );
  }

  async function handleCopyRecap() {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(recapMarkdown(selected));
      setCopiedRecap(true);
    } catch {
      setError('Could not copy the recap Markdown to the clipboard.');
    }
  }

  async function handleDelete(campaignId: string) {
    setError(null);
    try {
      await deleteTabletopCampaign(campaignId);
      const remaining = campaigns.filter((campaign) => campaign.id !== campaignId);
      setCampaigns(remaining);
      if (selectedId === campaignId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleGmTurn(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || gmBusy || !gmAction.trim()) return;
    setGmBusy(true);
    setError(null);
    setLastGm(null);
    try {
      const entry = await tabletopTurn(selected.id, {
        action: gmAction.trim(),
        npcId: gmNpcId || selected.npcs[0]?.id || '',
      });
      setLastGm(`${entry.npc_name || 'GM'}: ${entry.text || ''}`);
      setGmAction('');
      await refreshCampaign(selected.id);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setGmBusy(false);
    }
  }

  async function handleRoll(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || rolling) return;
    setRolling(true);
    setError(null);
    setLastRoll(null);
    try {
      const entry = await rollTabletopDice(selected.id, {
        notation,
        label: rollLabel,
      });
      setLastRoll(
        `${entry.notation ?? notation}: ${entry.total ?? 0} (rolled ${(entry.rolls ?? []).join(', ')}${
          entry.kept && entry.kept.length !== (entry.rolls ?? []).length
            ? `, kept ${entry.kept.join(', ')}`
            : ''
        })`,
      );
      setRollLabel('');
      await refreshCampaign(selected.id);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setRolling(false);
    }
  }

  async function handleInventory(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || invBusy || !invItem.trim()) return;
    setInvBusy(true);
    setError(null);
    try {
      await updateTabletopInventory(selected.id, {
        action: invAction,
        item: invItem.trim(),
        quantity: Math.max(1, Math.min(999, invQty || 1)),
      });
      setInvItem('');
      setInvQty(1);
      await refreshCampaign(selected.id);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setInvBusy(false);
    }
  }

  async function handleNote(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || noteBusy || !noteText.trim()) return;
    setNoteBusy(true);
    setError(null);
    try {
      await addTabletopNote(selected.id, { title: noteTitle.trim(), text: noteText.trim() });
      setNoteTitle('');
      setNoteText('');
      await refreshCampaign(selected.id);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setNoteBusy(false);
    }
  }

  function startEditCampaign() {
    if (!selected) return;
    setEditingCampaign(true);
    setECampaignName(selected.name);
  }

  async function handleSaveCampaign() {
    if (!selected || savingCampaign) return;
    if (!eCampaignName.trim()) return;
    setSavingCampaign(true);
    setError(null);
    try {
      replaceCampaign(
        await updateTabletopCampaign(selected.id, { name: eCampaignName.trim() }),
      );
      setEditingCampaign(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingCampaign(false);
    }
  }

  async function handleScribe() {
    if (!selected || scribing) return;
    setScribing(true);
    setError(null);
    try {
      replaceCampaign(await scribeTabletopCampaign(selected.id));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setScribing(false);
    }
  }

  async function handleDeleteNote(noteId: string) {
    if (!selected) return;
    setError(null);
    try {
      await deleteTabletopNote(selected.id, noteId);
      setCampaigns((previous) =>
        previous.map((campaign) =>
          campaign.id === selected.id
            ? { ...campaign, notes: campaign.notes.filter((note) => note.id !== noteId) }
            : campaign,
        ),
      );
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleIllustrate(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || artBusy || !artPrompt.trim()) return;
    setArtBusy(true);
    setError(null);
    try {
      const updated = await tabletopIllustrate(selected.id, {
        prompt: artPrompt.trim(),
        kind: artKind,
        npcId: artKind === 'portrait' && artNpc.trim() ? artNpc.trim() : undefined,
      });
      replaceCampaign(updated);
      setArtPrompt('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setArtBusy(false);
    }
  }

  async function handleAmbience(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || ambienceBusy || !ambiencePrompt.trim()) return;
    setAmbienceBusy(true);
    setError(null);
    try {
      const updated = await tabletopAmbience(selected.id, {
        prompt: ambiencePrompt.trim(),
        duration: ambienceDuration,
      });
      replaceCampaign(updated);
      setAmbiencePrompt('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAmbienceBusy(false);
    }
  }

  return (
    <div className="studio-page tt-studio">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Game Master / Tabletop Studio</p>
          <h1>Run a local tabletop campaign</h1>
          <p className="studio-lede">
            Keep a campaign with NPC cast, local dice rolls, shared inventory and session notes.
            Everything is stored on this machine and works without cloud calls.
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
      {loading && <p className="field-hint">Opening Tabletop Studio…</p>}

      <div className="creator-grid tt-grid">
        <section className="creator-card" aria-label="New campaign">
          <p className="eyebrow">Step 1</p>
          <h2>Start a campaign</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Campaign name</span>
              <input
                type="text"
                value={name}
                maxLength={100}
                placeholder="e.g. The Lantern Road"
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <fieldset className="field">
              <legend className="field-label">NPC cast (up to 6)</legend>
              <div className="tt-npc-picker">
                {presets.map((preset) => (
                  <label key={preset.id} className="tt-npc-check">
                    <input
                      type="checkbox"
                      checked={chosenNpcs.includes(preset.id)}
                      onChange={() => toggleNpc(preset.id)}
                    />
                    <span>
                      <strong>{preset.name}</strong>
                      <small>{preset.role}</small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="creator-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={creating || !name.trim()}
              >
                {creating ? 'Creating locally…' : 'Create campaign'}
              </button>
            </div>
          </form>

          <p className="eyebrow tt-list-label">Your campaigns</p>
          {campaigns.length === 0 && !loading ? (
            <p className="field-hint">No campaigns yet. Start one above.</p>
          ) : (
            <ul className="mv-project-list">
              {campaigns.map((campaign) => (
                <li key={campaign.id}>
                  <button
                    type="button"
                    className={`mv-project-item ${campaign.id === selectedId ? 'is-active' : ''}`.trim()}
                    onClick={() => setSelectedId(campaign.id)}
                  >
                    <strong>{campaign.name}</strong>
                    <span>
                      {campaign.npcs.length} NPC{campaign.npcs.length === 1 ? '' : 's'} ·{' '}
                      {campaign.notes.length} note{campaign.notes.length === 1 ? '' : 's'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selected && (
            <button
              type="button"
              className="text-button"
              onClick={() => void handleDelete(selected.id)}
            >
              Delete this campaign
            </button>
          )}
        </section>

        <section className="creator-card" aria-label="Game master turn">
          <p className="eyebrow">Step 1b</p>
          <h2>Tell the GM what you do</h2>
          {selected ? (
            <form className="creator-form" onSubmit={(event) => void handleGmTurn(event)}>
              <label className="field">
                <span className="field-label">NPC responding</span>
                <select value={gmNpcId || selected.npcs[0]?.id || ''} onChange={(event) => setGmNpcId(event.target.value)}>
                  {selected.npcs.map((npc) => (
                    <option key={npc.id} value={npc.id}>
                      {npc.name} ({npc.role})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Player action</span>
                <textarea
                  rows={2}
                  value={gmAction}
                  maxLength={600}
                  placeholder="I ask the innkeeper about the lantern road."
                  onChange={(event) => setGmAction(event.target.value)}
                />
              </label>
              <div className="creator-actions">
                <button type="submit" className="primary-button" disabled={gmBusy || !gmAction.trim()}>
                  {gmBusy ? 'GM is thinking…' : 'Send action'}
                </button>
              </div>
            </form>
          ) : (
            <p className="field-hint">Create or pick a campaign to talk to the GM.</p>
          )}
          {selected && !selected.npcs.length && (
            <p className="field-hint">Add at least one NPC preset to hear from a host.</p>
          )}
          {lastGm && (
            <p className="tt-roll-result" role="status">
              {lastGm}
            </p>
          )}
        </section>

        <section className="creator-card" aria-label="Dice roller">
          <p className="eyebrow">Step 2</p>
          <h2>Roll dice locally</h2>
          {selected ? (
            <>
              <form className="creator-form" onSubmit={(event) => void handleRoll(event)}>
                <label className="field">
                  <span className="field-label">Dice notation</span>
                  <input
                    type="text"
                    value={notation}
                    maxLength={40}
                    placeholder="d20, 2d6+3, 4d6kh3"
                    onChange={(event) => setNotation(event.target.value)}
                  />
                  <span className="field-hint">
                    Supports d20, 2d6+3, 4d6kh3 (keep highest) and similar local rolls.
                  </span>
                </label>
                <label className="field">
                  <span className="field-label">What is this roll for? (optional)</span>
                  <input
                    type="text"
                    value={rollLabel}
                    maxLength={80}
                    placeholder="e.g. Stealth check"
                    onChange={(event) => setRollLabel(event.target.value)}
                  />
                </label>
                <div className="creator-actions">
                  <button
                    type="submit"
                    className="primary-button"
                    disabled={rolling || !notation.trim()}
                  >
                    {rolling ? 'Rolling…' : 'Roll dice'}
                  </button>
                </div>
              </form>
              {lastRoll && (
                <p className="tt-roll-result" role="status">
                  {lastRoll}
                </p>
              )}
              <div className="tt-log">
                <p className="field-label">Recent rolls & camp log</p>
                {selected.log.length === 0 ? (
                  <p className="field-hint">No rolls or notes logged yet.</p>
                ) : (
                  <ul>
                    {[...selected.log]
                      .reverse()
                      .slice(0, 8)
                      .map((entry, index) => (
                        <li key={`${entry.at}-${index}`}>
                          {entry.type === 'roll'
                            ? `${entry.label ? `${entry.label}: ` : ''}${entry.notation} → ${entry.total}`
                            : entry.type === 'inventory'
                              ? `${entry.action} ${entry.quantity} × ${entry.item}`
                              : entry.type === 'gm'
                                ? `GM (${entry.npc_name || 'NPC'}): ${entry.text || ''}`
                                : `note: ${entry.title || 'session note'}`}
                        </li>
                      ))}
                  </ul>
                )}
              </div>
            </>
          ) : (
            <p className="field-hint">Create or pick a campaign to start rolling.</p>
          )}
        </section>
      </div>

      {selected && (
        <>
          <section className="mv-board" aria-label="Campaign sheet">
            <div className="mv-board-head">
              <div>
                <p className="eyebrow">Step 3 · Campaign sheet</p>
                <h2>{selected.name}</h2>
                <p className="field-hint">{selected.rules}</p>
              </div>
              <div className="mv-board-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={
                    scribing || (selected.notes.length === 0 && selected.log.length === 0)
                  }
                  onClick={() => void handleScribe()}
                >
                  {scribing ? 'Labeling speakers…' : 'Label speakers & chapters'}
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={editingCampaign}
                  onClick={startEditCampaign}
                >
                  Edit campaign
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={handleDownloadRecap}
                >
                  Download recap (Markdown)
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void handleCopyRecap()}
                >
                  {copiedRecap ? 'Recap copied' : 'Copy recap (Markdown)'}
                </button>
                <a
                  className="secondary-button"
                  href={`/api/tabletop/campaigns/${encodeURIComponent(selected.id)}/export?format=pdf`}
                  download={`${selected.id}-recap.pdf`}
                >
                  Download recap PDF
                </a>
                <a
                  className="secondary-button"
                  href={`/api/tabletop/campaigns/${encodeURIComponent(selected.id)}/export?format=json`}
                  download={`${selected.id}-recap.json`}
                >
                  Download recap JSON
                </a>
              </div>
            </div>
            {editingCampaign && (
              <div className="creator-form">
                <label className="field">
                  <span className="field-label">Campaign name</span>
                  <input
                    value={eCampaignName}
                    maxLength={100}
                    onChange={(event) => setECampaignName(event.target.value)}
                  />
                </label>
                <div className="creator-actions">
                  <button
                    type="button"
                    className="primary-button"
                    disabled={savingCampaign || !eCampaignName.trim()}
                    onClick={() => void handleSaveCampaign()}
                  >
                    {savingCampaign ? 'Saving...' : 'Save campaign name'}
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
            {selected.scribe && (
              <ScribeSummary result={selected.scribe} label="Tabletop scribe" />
            )}
            <div className="tt-cast-grid">
              {selected.npcs.map((npc) => {
                const preset = presets.find((item) => item.id === npc.id);
                return (
                  <article key={npc.id} className="tt-cast-card">
                    <span className="eyebrow">{npc.role}</span>
                    <h3>{npc.name}</h3>
                    {preset && (
                      <>
                        <p className="field-hint">{preset.traits.join(' · ')}</p>
                        <p>{preset.hook}</p>
                        <p className="field-hint">{preset.voice_hint}</p>
                      </>
                    )}
                  </article>
                );
              })}
            </div>
            <section className="mv-render-panel" aria-label="Campaign art & ambience">
              <div className="mv-render-head">
                <div>
                  <p className="eyebrow">Campaign art &amp; ambience</p>
                  <h3>Illustrate and score the table</h3>
                </div>
              </div>
              <div className="creator-grid tt-grid">
                <form className="creator-form" onSubmit={(event) => void handleIllustrate(event)}>
                  <label className="field">
                    <span className="field-label">Illustration prompt</span>
                    <input
                      type="text"
                      value={artPrompt}
                      maxLength={500}
                      placeholder="e.g. A lantern-lit tavern at dusk"
                      onChange={(event) => setArtPrompt(event.target.value)}
                    />
                  </label>
                  <div className="tt-inline">
                    <label className="field">
                      <span className="field-label">Illustration kind</span>
                      <select
                        value={artKind}
                        onChange={(event) =>
                          setArtKind(event.target.value === 'portrait' ? 'portrait' : 'scene')
                        }
                      >
                        <option value="scene">Scene</option>
                        <option value="portrait">Portrait</option>
                      </select>
                    </label>
                    {artKind === 'portrait' && (
                      <label className="field">
                        <span className="field-label">Portrait NPC (optional)</span>
                        <input
                          type="text"
                          list="tt-portrait-npcs"
                          value={artNpc}
                          maxLength={80}
                          placeholder="e.g. Mara the Innkeeper"
                          onChange={(event) => setArtNpc(event.target.value)}
                        />
                        <datalist id="tt-portrait-npcs">
                          {selected.npcs.map((npc) => (
                            <option key={npc.id} value={npc.name} />
                          ))}
                        </datalist>
                      </label>
                    )}
                  </div>
                  <div className="creator-actions">
                    <button
                      type="submit"
                      className="secondary-button"
                      disabled={artBusy || !artPrompt.trim()}
                    >
                      {artBusy
                        ? 'Illustrating…'
                        : artKind === 'portrait'
                          ? 'Illustrate portrait'
                          : 'Illustrate scene'}
                    </button>
                  </div>
                </form>
                <form className="creator-form" onSubmit={(event) => void handleAmbience(event)}>
                  <label className="field">
                    <span className="field-label">Ambience prompt</span>
                    <input
                      type="text"
                      value={ambiencePrompt}
                      maxLength={400}
                      placeholder="e.g. Rain on a tavern roof"
                      onChange={(event) => setAmbiencePrompt(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Ambience duration</span>
                    <select
                      value={ambienceDuration}
                      onChange={(event) => setAmbienceDuration(Number(event.target.value) || 5)}
                    >
                      <option value={3}>3 seconds</option>
                      <option value={5}>5 seconds</option>
                      <option value={10}>10 seconds</option>
                    </select>
                  </label>
                  <div className="creator-actions">
                    <button
                      type="submit"
                      className="secondary-button"
                      disabled={ambienceBusy || !ambiencePrompt.trim()}
                    >
                      {ambienceBusy ? 'Adding ambience…' : 'Add ambience'}
                    </button>
                  </div>
                </form>
              </div>
              {(selected.illustrations ?? []).length > 0 && (
                <div className="mv-scene-grid">
                  {(selected.illustrations ?? []).map((art) => (
                    <figure key={art.id} className="mv-scene-card">
                      <div className="mv-scene-frame">
                        {art.image_url && (
                          <img
                            src={art.image_url}
                            alt={`${art.label || 'Campaign illustration'}${
                              art.prompt ? `: ${art.prompt}` : ''
                            }`}
                          />
                        )}
                      </div>
                      <figcaption className="mv-scene-body">
                        <span className="eyebrow">
                          {art.kind === 'portrait' ? 'Portrait' : 'Scene'}
                        </span>
                        <strong>{art.label || 'AI-generated'}</strong>
                        {art.prompt && <p className="mv-scene-lyrics">{art.prompt}</p>}
                        {art.note && <small className="field-hint">{art.note}</small>}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}
              {(selected.ambience ?? []).length > 0 && (
                <div className="clean-compare">
                  {(selected.ambience ?? []).map((clip) => {
                    const title = clip.title || clip.prompt || 'Campaign ambience';
                    return (
                      <div key={clip.id}>
                        <strong>{title}</strong>
                        <span className="field-hint">
                          {' '}
                          · {clip.label || 'AI-generated'} · {clip.duration}s
                        </span>
                        {clip.audio_url && (
                          <audio
                            className="mv-song-audio"
                            controls
                            src={clip.audio_url}
                            aria-label={`Ambience: ${title}`}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </section>

          <div className="creator-grid tt-grid">
            <section className="creator-card" aria-label="Inventory">
              <p className="eyebrow">Inventory</p>
              <h2>Shared party bag</h2>
              <form className="creator-form" onSubmit={(event) => void handleInventory(event)}>
                <div className="tt-inline">
                  <label className="field">
                    <span className="field-label">Action</span>
                    <select
                      value={invAction}
                      onChange={(event) =>
                        setInvAction(event.target.value === 'remove' ? 'remove' : 'add')
                      }
                    >
                      <option value="add">Add</option>
                      <option value="remove">Remove</option>
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">Item</span>
                    <input
                      type="text"
                      value={invItem}
                      maxLength={80}
                      placeholder="e.g. Rope"
                      onChange={(event) => setInvItem(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Qty</span>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={invQty}
                      onChange={(event) => setInvQty(Number(event.target.value) || 1)}
                    />
                  </label>
                </div>
                <div className="creator-actions">
                  <button
                    type="submit"
                    className="secondary-button"
                    disabled={invBusy || !invItem.trim()}
                  >
                    {invBusy ? 'Updating…' : 'Update inventory'}
                  </button>
                </div>
              </form>
              {selected.inventory.length === 0 ? (
                <p className="field-hint">The party bag is empty.</p>
              ) : (
                <ul className="tt-inventory">
                  {selected.inventory.map((entry) => (
                    <li key={entry.item}>
                      <strong>{entry.item}</strong>
                      <span>× {entry.quantity}</span>
                      {entry.note && <small>{entry.note}</small>}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="creator-card" aria-label="Session notes">
              <p className="eyebrow">Session notes</p>
              <h2>Keep track of the story</h2>
              <form className="creator-form" onSubmit={(event) => void handleNote(event)}>
                <label className="field">
                  <span className="field-label">Note title (optional)</span>
                  <input
                    type="text"
                    value={noteTitle}
                    maxLength={100}
                    placeholder="e.g. Session 1"
                    onChange={(event) => setNoteTitle(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Note text</span>
                  <textarea
                    rows={3}
                    value={noteText}
                    maxLength={2000}
                    placeholder="What happened, who they met, what to remember…"
                    onChange={(event) => setNoteText(event.target.value)}
                  />
                </label>
                <div className="creator-actions">
                  <button
                    type="submit"
                    className="secondary-button"
                    disabled={noteBusy || !noteText.trim()}
                  >
                    {noteBusy ? 'Saving…' : 'Add note'}
                  </button>
                </div>
              </form>
              {selected.notes.length > 0 && (
                <ul className="tt-notes">
                  {[...selected.notes].reverse().map((note) => (
                    <li key={note.id}>
                      <strong>{note.title || 'Session note'}</strong>
                      <p>{note.text}</p>
                      <small>{note.at}</small>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => void handleDeleteNote(note.id)}
                      >
                        Remove note
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
