import { request } from './http';
import type { ScanDocumentResult } from './scan';
import type { ScribeResult } from './scribe';
import type { SoundAttachment } from './sound';

export interface LiveShowScan extends ScanDocumentResult {
  updated_intro?: boolean;
}

export interface LiveShowCue {
  id: string;
  order: number;
  title: string;
  kind: string;
  kind_title: string;
  offset_seconds: number;
  duration_seconds: number;
  overlay_text: string;
  notes: string;
}

export interface LiveShowProject {
  id: string;
  title: string;
  host: string;
  intro: string;
  cues: LiveShowCue[];
  scribe?: ScribeResult | null;
  scan?: LiveShowScan | null;
  sound?: SoundAttachment | null;
  sound_id?: string;
  sound_title?: string;
  sound_audio_url?: string;
  label: string;
  note: string;
  created_at: string;
  updated_at: string;
  page_url: string;
  export_url: string;
  json_url: string;
}

export function liveShowProjects(): Promise<{ projects: LiveShowProject[] }> {
  return request<{ projects: LiveShowProject[] }>('/api/live-show/projects');
}

export function createLiveShowProject(input: {
  title: string;
  host?: string;
  intro?: string;
}): Promise<LiveShowProject> {
  return request<LiveShowProject>('/api/live-show/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      host: input.host ?? '',
      intro: input.intro ?? '',
    }),
  });
}

export function updateLiveShowProject(
  projectId: string,
  input: { title?: string; host?: string; intro?: string },
): Promise<LiveShowProject> {
  return request<LiveShowProject>(`/api/live-show/projects/${encodeURIComponent(projectId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      host: input.host,
      intro: input.intro,
    }),
  });
}

export function deleteLiveShowProject(projectId: string): Promise<void> {
  return request<void>(`/api/live-show/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
}

export function attachLiveShowSound(
  projectId: string,
  soundId: string,
): Promise<LiveShowProject> {
  return request<LiveShowProject>(
    `/api/live-show/projects/${encodeURIComponent(projectId)}/sound`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sound_id: soundId }),
    },
  );
}

export function clearLiveShowSound(projectId: string): Promise<LiveShowProject> {
  return request<LiveShowProject>(
    `/api/live-show/projects/${encodeURIComponent(projectId)}/sound`,
    { method: 'DELETE' },
  );
}

export function scribeLiveShowProject(projectId: string): Promise<LiveShowProject> {
  return request<LiveShowProject>(
    `/api/live-show/projects/${encodeURIComponent(projectId)}/scribe`,
    { method: 'POST' },
  );
}

export function scanLiveShowProject(
  projectId: string,
  file: File,
  replace = false,
): Promise<LiveShowProject> {
  const form = new FormData();
  form.append('file', file, file.name);
  form.append('replace', replace ? 'true' : 'false');
  return request<LiveShowProject>(
    `/api/live-show/projects/${encodeURIComponent(projectId)}/scan`,
    { method: 'POST', body: form },
  );
}

export function addLiveShowCue(
  projectId: string,
  input: {
    title: string;
    offsetSeconds: number;
    durationSeconds: number;
    kind: string;
    overlayText?: string;
    notes?: string;
  },
): Promise<LiveShowCue> {
  return request<LiveShowCue>(
    `/api/live-show/projects/${encodeURIComponent(projectId)}/cues`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: input.title,
        offset_seconds: input.offsetSeconds,
        duration_seconds: input.durationSeconds,
        kind: input.kind,
        overlay_text: input.overlayText ?? '',
        notes: input.notes ?? '',
      }),
    },
  );
}

export function updateLiveShowCue(
  projectId: string,
  cueId: string,
  input: {
    title: string;
    offsetSeconds: number;
    durationSeconds: number;
    kind: string;
    overlayText?: string;
    notes?: string;
  },
): Promise<LiveShowCue> {
  return request<LiveShowCue>(
    `/api/live-show/projects/${encodeURIComponent(projectId)}/cues/${encodeURIComponent(cueId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: input.title,
        offset_seconds: input.offsetSeconds,
        duration_seconds: input.durationSeconds,
        kind: input.kind,
        overlay_text: input.overlayText ?? '',
        notes: input.notes ?? '',
      }),
    },
  );
}

export function deleteLiveShowCue(projectId: string, cueId: string): Promise<void> {
  return request<void>(
    `/api/live-show/projects/${encodeURIComponent(projectId)}/cues/${encodeURIComponent(cueId)}`,
    { method: 'DELETE' },
  );
}
