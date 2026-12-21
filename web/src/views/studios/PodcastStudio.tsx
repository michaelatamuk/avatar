import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addPodcastTurn,
  createPodcastEpisode,
  deletePodcastEpisode,
  finishPodcastEpisode,
  podcastEpisodes,
  scribePodcastEpisode,
  type PodcastEpisode,
} from '../../api/studios';
import { createCleanClip, type CleanClip } from '../../api/clean';
import { usePersonasOptional } from '../../state/PersonasProvider';
import { useVoice } from '../../state/VoiceProvider';
import { MixMasterPanel } from '../tools/MixMasterPanel';
import { SensePanel } from '../tools/SensePanel';
import { RevoicePanel } from './RevoicePanel';
import { triggerBlobDownload } from './utils';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function CleanRecording() {
  const [audio, setAudio] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clip, setClip] = useState<CleanClip | null>(null);

  async function handleClean(event: React.FormEvent) {
    event.preventDefault();
    if (!audio || busy) return;
    setBusy(true);
    setError(null);
    try {
      setClip(await createCleanClip({ audio, mode: 'denoise' }));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="creator-card clean-recording" aria-label="Clean a recording">
      <p className="eyebrow">Audio utility</p>
      <h2>Clean a recording</h2>
      <form className="creator-form" onSubmit={(event) => void handleClean(event)}>
        <label className="field">
          <span className="field-label">Recording to clean</span>
          <input
            type="file"
            accept="audio/*"
            onChange={(event) => {
              setAudio(event.target.files?.[0] ?? null);
              setError(null);
            }}
          />
        </label>
        <p className="field-hint">Mode: Reduce noise (basic local filter). Runs on this machine.</p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="creator-actions">
          <button type="submit" className="primary-button" disabled={!audio || busy}>
            {busy ? 'Cleaning locally…' : 'Clean recording'}
          </button>
        </div>
      </form>
      {clip && (
        <div className="creator-form">
          <div className="creator-audio">
            <audio controls src={clip.audio_url} aria-label="Cleaned recording" />
          </div>
          <span className="imagine-badge">{clip.label}</span>
          <p className="creator-note">{clip.note}</p>
          <div className="creator-actions">
            <a
              className="ui-button ui-button-secondary"
              href={`${clip.audio_url}?download=1`}
              download
            >
              Download cleaned recording
            </a>
          </div>
        </div>
      )}
    </section>
  );
}

export function PodcastStudio() {
  const personas = usePersonasOptional()?.personas ?? [];
  const { synthesize } = useVoice();
  const [episodes, setEpisodes] = useState<PodcastEpisode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [topic, setTopic] = useState('');
  const [hostPersonaId, setHostPersonaId] = useState('');
  const [guestName, setGuestName] = useState('Guest');
  const [creating, setCreating] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [answer, setAnswer] = useState('');
  const [sending, setSending] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [scribing, setScribing] = useState(false);
  const [scribeError, setScribeError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showMixMaster, setShowMixMaster] = useState(false);

  useEffect(() => {
    let cancelled = false;
    podcastEpisodes()
      .then((data) => {
        if (cancelled) return;
        setEpisodes(data.episodes);
        setSelectedId((current) => current ?? data.episodes[0]?.id ?? null);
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

  useEffect(() => {
    if (hostPersonaId || personas.length === 0) return;
    setHostPersonaId(personas[0].id);
  }, [hostPersonaId, personas]);

  const selected = useMemo(
    () => episodes.find((episode) => episode.id === selectedId) ?? null,
    [episodes, selectedId],
  );

  useEffect(() => {
    setAnswer('');
    setAudioUrl(null);
    setActionError(null);
    setScribeError(null);
  }, [selected?.id]);

  const today = new Date().toISOString().slice(0, 10);
  const openers: PodcastEpisode[] = episodes.filter((episode) => episode.status !== 'ready');
  const finished: PodcastEpisode[] = episodes.filter((episode) => episode.status === 'ready');

  async function handleStart(event: React.FormEvent) {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      const host = personas.find((persona) => persona.id === hostPersonaId) ?? personas[0];
      const episode = await createPodcastEpisode({
        topic: topic.trim(),
        host_name: host?.name ?? 'Nova',
        guest_name: guestName.trim() || 'Guest',
        persona_id: host?.id ?? '',
      });
      setEpisodes((previous) => [episode, ...previous]);
      setSelectedId(episode.id);
      setTopic('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleSend(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || sending || !answer.trim()) return;
    setSending(true);
    setError(null);
    setActionError(null);
    try {
      const updated = await addPodcastTurn(selected.id, answer.trim());
      setEpisodes((previous) => previous.map((episode) => (episode.id === updated.id ? updated : episode)));
      setAnswer('');
      setAudioUrl(null);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSending(false);
    }
  }

  async function handleFinish() {
    if (!selected || finishing) return;
    setFinishing(true);
    setError(null);
    setActionError(null);
    try {
      const updated = await finishPodcastEpisode(selected.id);
      setEpisodes((previous) => previous.map((episode) => (episode.id === updated.id ? updated : episode)));
      setAudioUrl(null);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setFinishing(false);
    }
  }

  async function handleScribe() {
    if (!selected || scribing) return;
    setScribing(true);
    setScribeError(null);
    try {
      const updated = await scribePodcastEpisode(selected.id);
      setEpisodes((previous) => previous.map((episode) => (episode.id === updated.id ? updated : episode)));
    } catch (caught) {
      setScribeError(errorMessage(caught));
    } finally {
      setScribing(false);
    }
  }

  async function handleDelete(episodeId: string) {
    setError(null);
    try {
      await deletePodcastEpisode(episodeId);
      const remaining = episodes.filter((episode) => episode.id !== episodeId);
      setEpisodes(remaining);
      if (selectedId === episodeId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function playLatestQuestion() {
    if (!selected || speaking) return;
    const lastHost = [...selected.turns].reverse().find((turn) => turn.role === 'host');
    if (!lastHost) return;
    setSpeaking(true);
    setActionError(null);
    try {
      const blob = await synthesize(lastHost.text, 'en', selected.persona_id || undefined);
      setAudioUrl(URL.createObjectURL(blob));
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setSpeaking(false);
    }
  }

  function downloadTranscript() {
    if (!selected) return;
    const lines = [
      `# ${selected.title}`,
      '',
      `Host: ${selected.host_name} · Guest: ${selected.guest_name} · ${today}`,
      '',
      ...selected.turns.map(
        (turn) => `**${turn.role === 'host' ? selected.host_name : selected.guest_name}:** ${turn.text}`,
      ),
    ];
    if (selected.summary) {
      lines.push('', '## Summary', selected.summary, '', '## Show notes');
      selected.show_notes.forEach((note) => lines.push(`- ${note}`));
    }
    const slug =
      selected.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'episode';
    triggerBlobDownload(new Blob([lines.join('\n')], { type: 'text/markdown' }), `${slug}.md`);
  }

  function EpisodeList({ items, label }: { items: PodcastEpisode[]; label: string }) {
    if (items.length === 0) return null;
    return (
      <div className="creator-list-group">
        <p className="field-label">{label}</p>
        <ul className="creator-list">
          {items.map((episode) => (
            <li key={episode.id}>
              <button
                type="button"
                className={`creator-list-item ${episode.id === selectedId ? 'is-active' : ''}`.trim()}
                aria-pressed={episode.id === selectedId}
                onClick={() => setSelectedId(episode.id)}
              >
                <strong>{episode.title}</strong>
                <span>
                  {episode.host_name} · {episode.turns.filter((turn) => turn.role === 'guest').length}{' '}
                  answers
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="creator-studio podcast-studio">
      <div className="studios-breadcrumb">
        <Link to="/studios">← All studios</Link>
      </div>
      <header className="studios-view-head">
        <p className="eyebrow">Podcast / Interview Studio</p>
        <h1>Record an interview with a persona host</h1>
        <p className="studios-shelf-sub">
          Pick a topic and a persona; the host asks the questions, you answer in your own words, and
          at the end you get a summary, show notes and clip ideas.
        </p>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="field-hint">Opening Podcast / Interview Studio…</p>}

      <div className="creator-grid">
        <section className="creator-card" aria-label="Start an episode">
          <p className="eyebrow">Step 1</p>
          <h2>Start an episode</h2>
          <form className="creator-form" onSubmit={(event) => void handleStart(event)}>
            <label className="field">
              <span className="field-label">Episode topic</span>
              <input
                type="text"
                value={topic}
                maxLength={160}
                onChange={(event) => setTopic(event.target.value)}
                placeholder="e.g. What I learned building a local AI studio"
                required
              />
            </label>
            <div className="creator-form-row">
              <label className="field">
                <span className="field-label">Host persona</span>
                <select
                  value={hostPersonaId}
                  onChange={(event) => setHostPersonaId(event.target.value)}
                >
                  {personas.map((persona) => (
                    <option key={persona.id} value={persona.id}>
                      {persona.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Your name (guest)</span>
                <input
                  type="text"
                  value={guestName}
                  maxLength={80}
                  onChange={(event) => setGuestName(event.target.value)}
                />
              </label>
            </div>
            <button type="submit" className="primary-button" disabled={creating || !topic.trim()}>
              {creating ? 'Starting…' : 'Start episode'}
            </button>
          </form>
        </section>

        <section className="creator-card" aria-label="Saved episodes">
          <p className="eyebrow">Your episodes</p>
          <h2>Saved episodes</h2>
          {episodes.length === 0 ? (
            <p className="field-hint">No episodes yet. Start one on the left — the host will ask the first question.</p>
          ) : (
            <>
              <EpisodeList items={openers} label="In progress" />
              <EpisodeList items={finished} label="Finished" />
            </>
          )}
        </section>
      </div>

      <CleanRecording />

      <details className="creator-card podcast-revoice-card" aria-label="Revoice a guest clip">
        <summary>
          <strong>Revoice a guest clip</strong>
        </summary>
        <RevoicePanel />
      </details>

      <details
        className="creator-card podcast-mix-master-card"
        aria-label="Mix and master episode"
        onToggle={(event) => setShowMixMaster(event.currentTarget.open)}
      >
        <summary>
          <strong>Mix and master audio</strong>
        </summary>
        {showMixMaster && <MixMasterPanel compact loadPresets={false} />}
      </details>

      <details className="creator-card podcast-sense-card" aria-label="Delivery signals (basic)">
        <summary>
          <strong>Check delivery signals (basic transcript heuristics)</strong>
        </summary>
        <SensePanel compact />
      </details>

      {selected && (
        <section className="creator-card creator-result" aria-label="Episode">
          <div className="creator-result-head">
            <div>
              <p className="eyebrow">
                {selected.status === 'ready' ? 'Finished episode' : 'Interview in progress'} · host{' '}
                {selected.host_name}
              </p>
              <h2>{selected.title}</h2>
            </div>
            <button
              type="button"
              className="text-button danger-text"
              onClick={() => void handleDelete(selected.id)}
            >
              Delete
            </button>
          </div>

          <div className="creator-transcript" aria-label="Interview transcript">
            {selected.turns.map((turn) => (
              <div key={turn.id} className={`creator-turn is-${turn.role}`}>
                <span className="creator-turn-name">
                  {turn.role === 'host' ? selected.host_name : selected.guest_name}
                </span>
                <p>{turn.text}</p>
              </div>
            ))}
          </div>

          <div className="creator-scribe">
            <div className="creator-actions">
              <button
                type="button"
                className="ui-button ui-button-secondary"
                disabled={scribing}
                onClick={() => void handleScribe()}
              >
                {scribing ? 'Labelling…' : 'Label speakers & chapters'}
              </button>
            </div>
            {scribeError && (
              <p className="form-error" role="alert">
                {scribeError}
              </p>
            )}
            {selected.scribe && (
              <div className="creator-scribe-result" aria-label="Speaker labels and chapters">
                <div className="imagine-badges">
                  <span className="imagine-badge imagine-badge-ai">{selected.scribe.label}</span>
                  {selected.scribe.speakers.map((speaker) => (
                    <span key={speaker} className="imagine-badge">
                      {speaker}
                    </span>
                  ))}
                </div>
                <p className="creator-note">{selected.scribe.note}</p>
                {selected.scribe.chapters.length > 0 && (
                  <div className="creator-sections">
                    {selected.scribe.chapters.map((chapter) => (
                      <article key={chapter.order} className="creator-section">
                        <h3>{chapter.title}</h3>
                        <span className="field-hint">
                          Turns {chapter.start_turn}–{chapter.end_turn}
                        </span>
                        <p>{chapter.summary}</p>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {selected.status !== 'ready' ? (
            <>
              <div className="creator-actions">
                <button
                  type="button"
                  className="ui-button ui-button-secondary"
                  disabled={speaking}
                  onClick={() => void playLatestQuestion()}
                >
                  {speaking ? 'Making audio…' : 'Play latest question'}
                </button>
              </div>
              {actionError && (
                <p className="form-error" role="alert">
                  {actionError}
                </p>
              )}
              {audioUrl && (
                <div className="creator-audio">
                  <audio controls autoPlay src={audioUrl} aria-label="Host question audio" />
                </div>
              )}
              <form className="creator-form" onSubmit={(event) => void handleSend(event)}>
                <label className="field">
                  <span className="field-label">Your answer</span>
                  <textarea
                    rows={4}
                    value={answer}
                    maxLength={2000}
                    onChange={(event) => setAnswer(event.target.value)}
                    placeholder="Answer the host in your own words…"
                  />
                </label>
                <div className="creator-actions">
                  <button
                    type="submit"
                    className="primary-button"
                    disabled={sending || !answer.trim()}
                  >
                    {sending ? 'Sending…' : 'Send answer'}
                  </button>
                  <button
                    type="button"
                    className="ui-button ui-button-secondary"
                    disabled={finishing}
                    onClick={() => void handleFinish()}
                  >
                    {finishing ? 'Finishing…' : 'Finish episode'}
                  </button>
                </div>
              </form>
            </>
          ) : (
            <>
              <div className="creator-summary-card">
                <h3>Summary</h3>
                <p>{selected.summary}</p>
              </div>
              {selected.show_notes.length > 0 && (
                <div className="creator-key-points">
                  <h3>Show notes</h3>
                  <ul>
                    {selected.show_notes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </div>
              )}
              {selected.clips.length > 0 && (
                <div className="creator-clips">
                  <h3>Clip ideas</h3>
                  <div className="creator-sections">
                    {selected.clips.map((clip) => (
                      <article key={clip.quote} className="creator-section">
                        <p>“{clip.quote}”</p>
                        {clip.why && <span className="field-hint">{clip.why}</span>}
                      </article>
                    ))}
                  </div>
                </div>
              )}
              <div className="creator-actions">
                <button type="button" className="primary-button" onClick={downloadTranscript}>
                  Download transcript (.md)
                </button>
                <a
                  className="ui-button ui-button-secondary"
                  href={`/api/podcast/episodes/${encodeURIComponent(selected.id)}/export?format=pdf`}
                  download={`${selected.id}-notebook.pdf`}
                >
                  Download notebook PDF
                </a>
                <a
                  className="ui-button ui-button-secondary"
                  href={`/api/podcast/episodes/${encodeURIComponent(selected.id)}/export?format=json`}
                  download={`${selected.id}-notebook.json`}
                >
                  Download notebook JSON
                </a>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
