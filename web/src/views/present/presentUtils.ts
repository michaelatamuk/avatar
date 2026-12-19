import type { RenderJob } from '../../types';

export const DUB_LANGUAGES = [
  { code: 'ru', label: 'Russian' },
  { code: 'en', label: 'English' },
  { code: 'zh', label: 'Chinese (Mandarin)' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'it', label: 'Italian' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'ar', label: 'Arabic' },
  { code: 'hi', label: 'Hindi' },
  { code: 'tr', label: 'Turkish' },
  { code: 'uk', label: 'Ukrainian' },
  { code: 'pl', label: 'Polish' },
  { code: 'nl', label: 'Dutch' },
  { code: 'vi', label: 'Vietnamese' },
  { code: 'th', label: 'Thai' },
  { code: 'id', label: 'Indonesian' },
];

export function titleFromScript(script: string): string {
  const cleaned = script
    .replace(/[#*_`>\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = cleaned.split(' ').slice(0, 7).join(' ');
  return (words.length > 60 ? `${words.slice(0, 57)}…` : words) || 'Presenter clip';
}

export function slugForName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'avatar';
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
}

/** Reading estimate for script pacing — about 150 spoken words per minute. */
export function estimateSeconds(text: string): number {
  const words = countWords(text);
  if (words === 0) return 0;
  return Math.max(1, Math.round((words / 150) * 60));
}

export function formatDuration(seconds: number): string {
  if (seconds <= 0) return '0s';
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest === 0 ? `${minutes}m` : `${minutes}m ${rest}s`;
}

export function jobStatusLabel(status: string): string {
  if (status === 'ready') return 'Ready';
  if (status === 'rendering') return 'Rendering…';
  if (status === 'queued') return 'Queued';
  if (status === 'failed') return 'Failed';
  return status;
}

export function isJobActive(job: Pick<RenderJob, 'status'> | null | undefined): boolean {
  return Boolean(job && (job.status === 'queued' || job.status === 'rendering'));
}

export interface PresentProject {
  id: string;
  title: string;
  jobIds: string[];
  createdAt: string;
}

const PROJECT_KEY = 'avatar.presentProject.v1';

export function loadPresentProject(): PresentProject | null {
  try {
    const raw = window.localStorage.getItem(PROJECT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PresentProject;
    if (!parsed || typeof parsed.id !== 'string' || !Array.isArray(parsed.jobIds)) return null;
    return { ...parsed, title: parsed.title || 'Clip project' };
  } catch {
    return null;
  }
}

export function savePresentProject(project: PresentProject): void {
  try {
    window.localStorage.setItem(PROJECT_KEY, JSON.stringify(project));
  } catch {
    // storage unavailable; clipboard/project state stays in memory
  }
}

export function startPresentProject(title = 'Clip project'): PresentProject {
  const project: PresentProject = {
    id: `project-${Date.now().toString(36)}`,
    title,
    jobIds: [],
    createdAt: new Date().toISOString(),
  };
  savePresentProject(project);
  return project;
}

export function addClipToProject(jobId: string, title = 'Clip project'): PresentProject {
  const current = loadPresentProject() ?? startPresentProject(title);
  if (current.jobIds.includes(jobId)) return current;
  const next = { ...current, jobIds: [...current.jobIds, jobId] };
  savePresentProject(next);
  return next;
}

export function removeClipFromProject(jobId: string): PresentProject | null {
  const current = loadPresentProject();
  if (!current) return null;
  const next = { ...current, jobIds: current.jobIds.filter((id) => id !== jobId) };
  savePresentProject(next);
  return next;
}

export function clearPresentProject(): void {
  try {
    window.localStorage.removeItem(PROJECT_KEY);
  } catch {
    // storage unavailable
  }
}
