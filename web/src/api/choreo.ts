import { request } from './http';
import type { MirrorAnalysis } from './mirror';
import type { ScanDocumentResult } from './scan';
import type { ScribeResult } from './scribe';

export interface ChoreoScan extends ScanDocumentResult {
  updated_notes?: boolean;
}

export interface ChoreoMove {
  id: string;
  order: number;
  name: string;
  counts: number;
  instruction: string;
  formation: string;
}

export interface ChoreoProject {
  id: string;
  title: string;
  song_title: string;
  bpm: number;
  style: string;
  moves: ChoreoMove[];
  notes?: string;
  scribe?: ScribeResult | null;
  scan?: ChoreoScan | null;
  mirror?: MirrorAnalysis | null;
  label: string;
  note: string;
  created_at: string;
  updated_at: string;
  page_url: string;
  export_url: string;
  json_url: string;
}

export function choreoProjects(): Promise<{ projects: ChoreoProject[] }> {
  return request<{ projects: ChoreoProject[] }>('/api/choreo/projects');
}

export function createChoreoProject(input: {
  title: string;
  songTitle?: string;
  bpm: number;
  style?: string;
}): Promise<ChoreoProject> {
  return request<ChoreoProject>('/api/choreo/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      song_title: input.songTitle ?? '',
      bpm: input.bpm,
      style: input.style ?? '',
    }),
  });
}

export function updateChoreoProject(
  projectId: string,
  input: { title?: string; songTitle?: string; bpm?: number; style?: string },
): Promise<ChoreoProject> {
  return request<ChoreoProject>(`/api/choreo/projects/${encodeURIComponent(projectId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      song_title: input.songTitle,
      bpm: input.bpm,
      style: input.style,
    }),
  });
}

export function scribeChoreoProject(projectId: string): Promise<ChoreoProject> {
  return request<ChoreoProject>(`/api/choreo/projects/${encodeURIComponent(projectId)}/scribe`, {
    method: 'POST',
  });
}

export function scanChoreoProject(
  projectId: string,
  file: File,
  replace = false,
): Promise<ChoreoProject> {
  const form = new FormData();
  form.append('file', file, file.name);
  form.append('replace', replace ? 'true' : 'false');
  return request<ChoreoProject>(
    `/api/choreo/projects/${encodeURIComponent(projectId)}/scan`,
    { method: 'POST', body: form },
  );
}

export function mirrorChoreoProject(projectId: string, file: File): Promise<ChoreoProject> {
  const form = new FormData();
  form.append('file', file, file.name);
  return request<ChoreoProject>(
    `/api/choreo/projects/${encodeURIComponent(projectId)}/mirror`,
    { method: 'POST', body: form },
  );
}

export function deleteChoreoProject(projectId: string): Promise<void> {
  return request<void>(`/api/choreo/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
}

export function addChoreoMove(
  projectId: string,
  input: { name: string; counts: number; instruction?: string; formation?: string },
): Promise<ChoreoMove> {
  return request<ChoreoMove>(`/api/choreo/projects/${encodeURIComponent(projectId)}/moves`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: input.name,
      counts: input.counts,
      instruction: input.instruction ?? '',
      formation: input.formation ?? '',
    }),
  });
}

export function updateChoreoMove(
  projectId: string,
  moveId: string,
  input: { name?: string; counts?: number; instruction?: string; formation?: string },
): Promise<ChoreoMove> {
  return request<ChoreoMove>(
    `/api/choreo/projects/${encodeURIComponent(projectId)}/moves/${encodeURIComponent(moveId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: input.name,
        counts: input.counts,
        instruction: input.instruction,
        formation: input.formation,
      }),
    },
  );
}

export function deleteChoreoMove(projectId: string, moveId: string): Promise<void> {
  return request<void>(
    `/api/choreo/projects/${encodeURIComponent(projectId)}/moves/${encodeURIComponent(moveId)}`,
    { method: 'DELETE' },
  );
}
