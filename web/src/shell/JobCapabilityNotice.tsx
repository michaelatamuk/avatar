import { useState } from 'react';
import type { Persona } from '../types';
import { usePersonas } from '../state/PersonasProvider';
import { Button } from '../ui/primitives';
import { useToast } from '../ui/Toast';
import {
  JOB_LABELS,
  personaEnabledJobs,
  personaHasJob,
  storePersonaJobs,
  type JobId,
} from './personaRole';

/**
 * Shown when the chosen persona can take on a job but has not enabled it yet.
 * One click saves the capability for this character; the same face, voice and memory follow.
 */
export function JobCapabilityNotice({
  persona,
  job,
}: {
  persona: Persona | null | undefined;
  job: JobId;
}) {
  const { updatePersona } = usePersonas();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);

  if (!persona || personaHasJob(persona, job)) return null;
  const label = JOB_LABELS[job];

  async function enable() {
    if (!persona) return;
    setBusy(true);
    try {
      const current: JobId[] = personaEnabledJobs(persona);
      const next: JobId[] = current.includes(job) ? current : [...current, job];
      const tools = next.includes('tools') ? true : Boolean(persona.tools_enabled);
      storePersonaJobs(persona.id, next);
      await updatePersona(persona.id, { enabled_jobs: next, tools_enabled: tools });
      showToast(`${label} enabled for ${persona.name}`, 'success');
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Could not enable that job for this persona.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="job-capability-notice" role="note">
      <p>
        <strong>
          {persona.name} can take on {label}.
        </strong>{' '}
        Turn it on for this character — the same face, voice and memory come with it.
      </p>
      <Button size="sm" onClick={() => void enable()} disabled={busy}>
        {busy ? 'Enabling…' : `Enable ${label} for ${persona.name}`}
      </Button>
    </div>
  );
}
