import type { Persona } from '../types';

export const PERSONA_ROLE_LABELS: Record<string, string> = {
  companion: 'Companion',
  coach: 'Speaking coach',
  assistant: 'Document guide',
  presenter: 'Presenter',
};

export function personaRoleLabel(
  persona: Pick<Persona, 'mode' | 'role_label'> | null | undefined,
): string {
  if (!persona) return 'Persona';
  const explicit = persona.role_label?.trim();
  if (explicit) return explicit;
  return PERSONA_ROLE_LABELS[persona.mode] ?? 'Persona';
}

export function personaDisplayName(
  persona: Pick<Persona, 'name' | 'mode' | 'role_label'>,
): string {
  return `${persona.name} · ${personaRoleLabel(persona)}`;
}

/** Jobs a persona can help with today (legacy presets derive this from mode). */
export const JOB_IDS = ['practice', 'present', 'ask', 'talk', 'tools'] as const;
export type JobId = (typeof JOB_IDS)[number];

export const JOB_LABELS: Record<JobId, string> = {
  practice: 'Practice',
  present: 'Present',
  ask: 'Ask',
  talk: 'Talk',
  tools: 'Tools',
};

const MODE_DEFAULT_JOBS: Record<string, JobId[]> = {
  coach: ['practice', 'talk'],
  presenter: ['present', 'talk'],
  assistant: ['ask', 'talk', 'tools'],
  companion: ['talk', 'practice'],
};

export function personaEnabledJobs(
  persona: Pick<Persona, 'mode' | 'enabled_jobs'> | null | undefined,
): JobId[] {
  if (!persona) return [];
  if (Array.isArray(persona.enabled_jobs) && persona.enabled_jobs.length > 0) {
    return persona.enabled_jobs.filter((job): job is JobId =>
      (JOB_IDS as readonly string[]).includes(job),
    );
  }
  return MODE_DEFAULT_JOBS[persona.mode] ?? ['talk'];
}

export function personaHasJob(
  persona: Pick<Persona, 'mode' | 'enabled_jobs'> | null | undefined,
  job: JobId,
): boolean {
  return personaEnabledJobs(persona).includes(job);
}
