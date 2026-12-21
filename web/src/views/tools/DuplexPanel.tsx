import { useEffect, useState } from 'react';
import {
  createDuplexSession,
  duplexInfo,
  sendDuplexTurn,
  type DuplexInfo,
} from '../../api/duplex';

const FALLBACK_NOTE =
  'Full-duplex speech-to-speech needs a local Omni worker (Qwen2.5-Omni/Qwen3-Omni/MiniCPM-o/Moshi); using the existing turn-based local STT + LLM + TTS pipeline with a latency note.';

const FALLBACK_LATENCY_NOTE =
  'Turn-based pipeline: it waits for your whole utterance, then runs STT + LLM + TTS one after another; there is no barge-in or full-duplex overlap.';

interface PanelTurn {
  id: string;
  transcript: string;
  reply: string;
  audioUrl: string | null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function DuplexPanel({ compact = false }: { compact?: boolean }) {
  const [info, setInfo] = useState<DuplexInfo | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [turns, setTurns] = useState<PanelTurn[]>([]);
  const [lastNote, setLastNote] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    duplexInfo()
      .then((data) => {
        if (!cancelled) setInfo(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    try {
      let id = sessionId;
      if (!id) {
        const created = await createDuplexSession({});
        id = created.id;
        setSessionId(id);
      }
      const result = await sendDuplexTurn(id, { text });
      setTurns((current) => [
        ...current,
        {
          id: result.turn_id,
          transcript: result.transcript,
          reply: result.reply,
          audioUrl: result.audio_url ?? null,
        },
      ]);
      setLastNote(result.note);
      setDraft('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  const note = info?.note ?? FALLBACK_NOTE;
  const latencyNote = info?.latency_note ?? FALLBACK_LATENCY_NOTE;

  return (
    <section
      className={`creator-card duplex-panel${compact ? ' is-compact' : ''}`}
      aria-label="Duplex conversation"
    >
      <p className="eyebrow">Wave 3 - Duplex / Omni</p>
      <h2>Try a turn-based voice conversation</h2>
      <p className="field-hint" role="status">
        <span className="imagine-badge">
          {info?.full_duplex_available ? 'Local Omni adapter pending' : 'Turn-based fallback'}
        </span>{' '}
        {note}
      </p>
      <p className="field-hint">{latencyNote}</p>
      <form className="creator-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field">
          <span className="field-label">Message for turn-based duplex</span>
          <input
            aria-label="Message for turn-based duplex"
            value={draft}
            maxLength={4000}
            placeholder="Say something to the avatar..."
            disabled={busy}
            onChange={(event) => setDraft(event.target.value)}
          />
        </label>
        <div className="creator-actions">
          <button type="submit" className="primary-button" disabled={busy || !draft.trim()}>
            {busy ? 'Running STT + LLM + TTS...' : 'Send turn'}
          </button>
        </div>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {turns.length > 0 && (
        <div className="scan-result" aria-label="Duplex transcript">
          <ol className="duplex-turns">
            {turns.map((turn) => (
              <li key={turn.id}>
                <p>
                  <strong>You:</strong> {turn.transcript}
                </p>
                <p>
                  <strong>Avatar:</strong> {turn.reply}
                </p>
                {turn.audioUrl && (
                  <audio aria-label="Duplex reply audio" controls src={turn.audioUrl} />
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
      {lastNote && <p className="creator-note">{lastNote}</p>}
    </section>
  );
}
