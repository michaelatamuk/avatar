import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Persona } from '../types';
import { ProvenanceModal } from './ProvenanceModal';

export interface ProvenanceChipProps {
  persona?: Pick<Persona, 'id' | 'name' | 'mode' | 'language' | 'system_prompt' | 'voice_id' | 'photo_url' | 'voice_ready' | 'knowledge_enabled' | 'is_preset' | 'created_at' | 'updated_at' | 'tagline'> | null;
  label?: string;
  className?: string;
}

/**
 * "AI-generated · How this was made" chip. With a persona it opens the provenance sheet;
 * without one (public share/embed pages) it links to the public verification page.
 */
export function ProvenanceChip({
  persona,
  label = 'AI-generated · How this was made',
  className = '',
}: ProvenanceChipProps) {
  const [open, setOpen] = useState(false);
  if (!persona) {
    return (
      <Link className={`provenance-chip ${className}`.trim()} to="/verify">
        {label}
      </Link>
    );
  }
  return (
    <>
      <button
        type="button"
        className={`provenance-chip ${className}`.trim()}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      {open && <ProvenanceModal persona={persona as Persona} onClose={() => setOpen(false)} />}
    </>
  );
}
