import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { api } from '../api';
import { PERSONA_ROLE_LABELS } from '../shell/personaRole';
import type { Persona } from '../types';
import { Modal } from '../ui/Modal';
import { Icon } from '../ui/Icon';

interface ImportPersonaModalProps {
  onClose: () => void;
  onImported: (persona: Persona) => void;
}

interface CardPreview {
  kind: string;
  name: string;
  mode: string;
  memories: number;
  notes: string;
}

function describeCard(raw: unknown): CardPreview {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Expected a JSON object.');
  }
  const card = raw as Record<string, unknown>;
  if (card.format === 'avatar-persona') {
    const persona = (card.persona ?? {}) as Record<string, unknown>;
    const name = typeof persona.name === 'string' ? persona.name.trim() : '';
    if (!name) throw new Error('The card is missing persona.name.');
    const memories = Array.isArray(persona.memories) ? persona.memories.length : 0;
    return {
      kind: 'Avatar persona card',
      name,
      mode: typeof persona.mode === 'string' ? persona.mode : 'companion',
      memories,
      notes: 'Instructions and memories are imported. Photos and voice samples never travel in cards.',
    };
  }
  const spec = typeof card.spec === 'string' ? card.spec : '';
  const data = (
    card.data && typeof card.data === 'object' ? card.data : card
  ) as Record<string, unknown>;
  if (spec.startsWith('chara_card') || 'description' in data || 'personality' in data || 'name' in data) {
    const name = typeof data.name === 'string' ? data.name.trim() : '';
    if (!name) throw new Error('The card is missing a name.');
    return {
      kind: spec ? `Character Card (${spec.replace('chara_card_', '')})` : 'Character card',
      name,
      mode: 'companion',
      memories: 0,
      notes: 'Only name, description and personality are imported. The card’s own system prompt, lorebook, regex scripts, greetings, embedded assets and tool grants are ignored.',
    };
  }
  throw new Error('Unrecognized card format. Use an Avatar persona card or a Character Card V2/V3 JSON.');
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function ImportPersonaModal({ onClose, onImported }: ImportPersonaModalProps) {
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const preview = useMemo<CardPreview | { error: string } | null>(() => {
    if (!text.trim()) return null;
    try {
      return describeCard(JSON.parse(text));
    } catch (parseError) {
      return { error: errorMessage(parseError) };
    }
  }, [text]);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function loadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 512 * 1024) {
      setError('That file is larger than 512 KB — persona cards are small JSON files.');
      return;
    }
    setText(await file.text());
    setError(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!text.trim() || submitting) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
      describeCard(parsed);
    } catch (parseError) {
      setError(errorMessage(parseError));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const persona = await api.importPersona(parsed);
      onImported(persona);
      onClose();
    } catch (importError) {
      setError(errorMessage(importError));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal titleId="import-title" className="import-modal" onClose={onClose} as="form" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <p className="eyebrow">Portable personas</p>
            <h2 id="import-title">Import a persona card</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <Icon name="close" size={18} />
          </button>
        </div>
        <p className="field-hint">
          Load an <strong>Avatar persona card</strong> (exported from another Avatar studio, including
          its memories) or a <strong>Character Card V2/V3 JSON</strong>. Cards are treated as untrusted:
          a new persona and id are always created, unknown fields are ignored, and media binaries are
          never imported. Your starter templates (Nova, Vera, Atlas and Lyra) stay as examples —
          importing adds a separate persona.
        </p>
        <label className="field">
          <span className="field-label">Card file (.json)</span>
          <input type="file" accept="application/json,.json" onChange={(event) => void loadFile(event)} />
        </label>
        <label className="field">
          <span className="field-label">Or paste the JSON</span>
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={7}
            spellCheck={false}
            placeholder='{"format": "avatar-persona", "version": 1, "persona": {...}}'
            className="card-json-input"
          />
        </label>
        {preview && 'error' in preview && (
          <p className="form-error" role="alert">
            {preview.error}
          </p>
        )}
        {preview && !('error' in preview) && (
          <div className="import-preview">
            <div className="import-preview-head">
              <span className="field-label">{preview.kind}</span>
              <span className="scenario-level">
                {PERSONA_ROLE_LABELS[preview.mode] ?? preview.mode}
              </span>
            </div>
            <p className="import-preview-name">{preview.name}</p>
            {preview.memories > 0 && <p className="note-meta">{preview.memories} memories included</p>}
            <p className="field-hint">{preview.notes}</p>
          </div>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={submitting || !preview || 'error' in preview}
          >
            {submitting ? 'Importing…' : 'Import persona'}
          </button>
        </div>
    </Modal>
  );
}
