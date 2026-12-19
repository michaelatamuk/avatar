import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import { absoluteUrl, copyText } from '../download';
import { formatTime } from '../format';
import type { Channel, Persona } from '../types';

interface ChannelsModalProps {
  persona: Persona;
  onClose: () => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function ChannelsModal({ persona, onClose }: ChannelsModalProps) {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('Website chat');
  const [title, setTitle] = useState('');
  const [welcome, setWelcome] = useState('');
  const [origins, setOrigins] = useState('');
  const [cidrs, setCidrs] = useState('');
  const [rateLimit, setRateLimit] = useState('0');
  const [maxConcurrent, setMaxConcurrent] = useState('0');
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [abilitiesJson, setAbilitiesJson] = useState('');
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [rotateConfirmId, setRotateConfirmId] = useState<string | null>(null);

  async function load() {
    try {
      setChannels(await api.channels(persona.id));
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

  async function create(event: FormEvent) {
    event.preventDefault();
    let abilities: { name: string; description: string; approval_required: boolean }[] = [];
    if (abilitiesJson.trim()) {
      try {
        const parsed = JSON.parse(abilitiesJson) as unknown;
        if (!Array.isArray(parsed)) throw new Error('Abilities must be a JSON array');
        abilities = parsed.map((item) => ({
          name: String((item as { name?: unknown }).name ?? ''),
          description: String((item as { description?: unknown }).description ?? ''),
          approval_required: (item as { approval_required?: unknown }).approval_required !== false,
        }));
      } catch (parseError) {
        setError(`Abilities JSON: ${errorMessage(parseError)}`);
        return;
      }
    }
    setCreating(true);
    setError(null);
    try {
      const created = await api.createChannel({
        persona_id: persona.id,
        name: name.trim() || 'Website chat',
        title: title.trim(),
        welcome: welcome.trim(),
        allowed_origins: origins.trim(),
        allowed_cidrs: cidrs.trim(),
        rate_limit_per_minute: Number(rateLimit) || 0,
        max_concurrent: Number(maxConcurrent) || 0,
        voice_enabled: voiceEnabled,
        abilities,
      });
      setChannels((previous) => [created, ...previous]);
      setTitle('');
      setWelcome('');
      setOrigins('');
      setCidrs('');
      setRateLimit('0');
      setMaxConcurrent('0');
      setAbilitiesJson('');
    } catch (createError) {
      setError(errorMessage(createError));
    } finally {
      setCreating(false);
    }
  }

  async function toggle(channel: Channel, patch?: Partial<Channel>) {
    setError(null);
    try {
      const updated = await api.updateChannel(
        channel.id,
        patch ?? { active: !channel.active },
      );
      setChannels((previous) => previous.map((item) => (item.id === updated.id ? updated : item)));
    } catch (toggleError) {
      setError(errorMessage(toggleError));
    }
  }

  async function remove(channelId: string) {
    if (deletingId !== channelId) {
      setDeletingId(channelId);
      return;
    }
    setError(null);
    try {
      await api.deleteChannel(channelId);
      setChannels((previous) => previous.filter((item) => item.id !== channelId));
      setDeletingId(null);
    } catch (deleteError) {
      setError(errorMessage(deleteError));
    }
  }

  async function rotate(channel: Channel) {
    if (rotateConfirmId !== channel.id) {
      setRotateConfirmId(channel.id);
      return;
    }
    setError(null);
    try {
      const updated = await api.rotateChannel(channel.id);
      setChannels((previous) =>
        previous.map((item) => (item.id === updated.id ? updated : item)),
      );
      setRotateConfirmId(null);
    } catch (rotateError) {
      setError(errorMessage(rotateError));
    }
  }

  function snippet(channel: Channel): string {
    return `<script src="${absoluteUrl('/embed.js')}" async></script>\n<avatar-stage token="${channel.token}"></avatar-stage>`;
  }

  async function copy(channel: Channel) {
    const ok = await copyText(snippet(channel));
    setCopiedId(ok ? channel.id : null);
    if (ok) window.setTimeout(() => setCopiedId(null), 1600);
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal channels-modal" role="dialog" aria-modal="true" aria-labelledby="channels-title">
        <div className="modal-head">
          <div>
            <p className="eyebrow">Visitor channels</p>
            <h2 id="channels-title">Embed {persona.name} on a website</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <p className="field-hint">
          A channel is a public, text-only chat widget scoped to this persona. Visitors never see
          prompts, keys or memory, and tools/voice are off in embeds. Restrict which websites may
          embed it, revoke it at any time, and delete it to remove its visitor conversations. Every
          widget shows an <strong>AI-generated content</strong> label.
        </p>
        <form className="channel-form" onSubmit={create}>
          <div className="field-grid">
            <label className="field">
              <span className="field-label">Channel name</span>
              <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="Website chat" />
            </label>
            <label className="field">
              <span className="field-label">Widget title</span>
              <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} placeholder={`Chat with ${persona.name}`} />
            </label>
          </div>
          <div className="field-grid">
            <label className="field">
              <span className="field-label">Welcome message</span>
              <input value={welcome} onChange={(event) => setWelcome(event.target.value)} maxLength={400} placeholder={`Hi! I'm ${persona.name}. Ask me anything.`} />
            </label>
            <label className="field">
              <span className="field-label">Allowed websites (optional)</span>
              <input value={origins} onChange={(event) => setOrigins(event.target.value)} maxLength={1000} placeholder="https://example.com, *.docs.example.com" />
            </label>
          </div>
          <div className="field-grid">
            <label className="field">
              <span className="field-label">Allowed IP addresses / CIDR (optional)</span>
              <input
                value={cidrs}
                onChange={(event) => setCidrs(event.target.value)}
                maxLength={1000}
                placeholder="203.0.113.0/24, 198.51.100.7"
              />
            </label>
            <label className="field">
              <span className="field-label">Per-IP messages per minute (0 = off)</span>
              <input
                type="number"
                min={0}
                max={600}
                value={rateLimit}
                onChange={(event) => setRateLimit(event.target.value)}
              />
            </label>
          </div>
          <label className="field">
            <span className="field-label">Concurrent visitors (0 = unlimited)</span>
            <input
              type="number"
              min={0}
              max={50}
              value={maxConcurrent}
              onChange={(event) => setMaxConcurrent(event.target.value)}
            />
            <span className="field-hint">
              Optional IP allowlist, per-address rate limit and concurrency cap protect the
              widget from abuse. Rotate a channel token to revoke a shared snippet instantly.
            </span>
          </label>
          <label className="field">
            <span className="field-label">Page abilities (optional JSON)</span>
            <textarea
              className="card-json-input channel-abilities-input"
              value={abilitiesJson}
              onChange={(event) => setAbilitiesJson(event.target.value)}
              rows={2}
              maxLength={4000}
              spellCheck={false}
              placeholder='[{"name":"open_pricing","description":"Open the pricing page","approval_required":true}]'
              disabled={creating}
            />
            <span className="field-hint">
              The persona can ask the host page to run one of these handlers (registered with{' '}
              <code>stage.registerAbility(name, fn)</code>); approval is required by default.
            </span>
          </label>
          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={voiceEnabled}
              onChange={(event) => setVoiceEnabled(event.target.checked)}
            />
            <span>Speak replies aloud (opt-in; uses the GPU worker TTS and the persona’s voice)</span>
          </label>
          <div className="channel-create-row">
            <span className="field-hint">Leave websites empty to allow any site, or list origins separated by commas.</span>
            <button type="submit" className="primary-button" disabled={creating}>
              {creating ? 'Creating…' : 'Create channel'}
            </button>
          </div>
        </form>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {loading ? (
          <p className="field-hint">Loading channels…</p>
        ) : channels.length === 0 ? (
          <p className="field-hint">No channels yet. Create one to get an embed snippet.</p>
        ) : (
          <ul className="channel-list">
            {channels.map((channel) => (
              <li key={channel.id} className={`channel-card ${channel.active ? '' : 'is-paused'}`}>
                <div className="channel-head">
                  <div>
                    <span className="channel-name">{channel.name}</span>
                    <span className={`job-status ${channel.active ? 'job-status-ready' : 'job-status-queued'}`}>
                      {channel.active ? 'active' : 'paused'}
                    </span>
                    <p className="note-meta">
                      {channel.title || `Chat with ${persona.name}`} ·{' '}
                      {channel.voice_enabled ? 'voice replies on' : 'text only'}
                      {channel.abilities && channel.abilities.length > 0
                        ? ` · ${channel.abilities.length} abilities`
                        : ''}{' '}
                      · created {formatTime(channel.created_at)}
                    </p>
                  </div>
                  <div className="channel-actions">
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => void toggle(channel, { voice_enabled: !channel.voice_enabled })}
                      title="Toggle spoken replies for this visitor channel"
                    >
                      {channel.voice_enabled ? 'Disable voice' : 'Enable voice'}
                    </button>
                    <button type="button" className="text-button" onClick={() => void toggle(channel)}>
                      {channel.active ? 'Pause' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      className={`text-button ${rotateConfirmId === channel.id ? 'is-confirming' : ''}`}
                      onClick={() => void rotate(channel)}
                      title="Replace the embed token; the old snippet stops working immediately"
                    >
                      {rotateConfirmId === channel.id ? 'Confirm rotate' : 'Rotate token'}
                    </button>
                    <button
                      type="button"
                      className={`text-button danger-text ${deletingId === channel.id ? 'is-confirming' : ''}`}
                      onClick={() => void remove(channel.id)}
                    >
                      {deletingId === channel.id ? 'Confirm delete' : 'Delete'}
                    </button>
                  </div>
                </div>
                <pre className="snippet-box">{snippet(channel)}</pre>
                <div className="channel-foot">
                  <span className="note-meta">
                    {channel.allowed_origins ? `Allowed: ${channel.allowed_origins}` : 'Any website may embed'}
                    {channel.allowed_cidrs ? ` · IPs: ${channel.allowed_cidrs}` : ''}
                    {channel.rate_limit_per_minute
                      ? ` · ${channel.rate_limit_per_minute}/min per IP`
                      : ''}
                    {channel.max_concurrent ? ` · ${channel.max_concurrent} concurrent` : ''}
                  </span>
                  <div className="channel-foot-actions">
                    <button type="button" className="ghost-button small-button" onClick={() => void copy(channel)}>
                      {copiedId === channel.id ? 'Copied' : 'Copy embed code'}
                    </button>
                    <a
                      className="text-button"
                      href={absoluteUrl(`/embed/${channel.token}`)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open page ↗
                    </a>
                  </div>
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
