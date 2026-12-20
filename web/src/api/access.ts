import { request } from './http';
import type { ScanDocumentResult } from './scan';
import type { ScribeResult } from './scribe';

export interface AccessLine {
  id: string;
  order: number;
  text: string;
}

export interface AccessProject {
  id: string;
  title: string;
  source_text: string;
  lines: AccessLine[];
  scan?: ScanDocumentResult | null;
  scribe?: ScribeResult | null;
  label: string;
  note: string;
  created_at: string;
  updated_at: string;
  page_url: string;
  export_url: string;
}

export interface AccessSignInfo {
  label: string;
  local_only: boolean;
  available: boolean;
  needs_local_sign_model: boolean;
  note: string;
}

export function accessSignInfo(): Promise<AccessSignInfo> {
  return request<AccessSignInfo>('/api/access/sign/info');
}

export function accessProjects(): Promise<{ projects: AccessProject[] }> {
  return request<{ projects: AccessProject[] }>('/api/access/projects');
}

export function createAccessProject(input: {
  title: string;
  source_text?: string;
}): Promise<AccessProject> {
  return request<AccessProject>('/api/access/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: input.title, source_text: input.source_text ?? '' }),
  });
}

export function updateAccessProject(
  projectId: string,
  input: { title?: string; source_text?: string },
): Promise<AccessProject> {
  return request<AccessProject>(`/api/access/projects/${encodeURIComponent(projectId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: input.title, source_text: input.source_text }),
  });
}

export function scanAccessProject(
  projectId: string,
  file: File,
  replace = false,
): Promise<AccessProject> {
  const form = new FormData();
  form.append('file', file, file.name);
  form.append('replace', replace ? 'true' : 'false');
  return request<AccessProject>(`/api/access/projects/${encodeURIComponent(projectId)}/scan`, {
    method: 'POST',
    body: form,
  });
}

export function scribeAccessProject(projectId: string): Promise<AccessProject> {
  return request<AccessProject>(
    `/api/access/projects/${encodeURIComponent(projectId)}/scribe`,
    { method: 'POST' },
  );
}

export function deleteAccessProject(projectId: string): Promise<void> {
  return request<void>(`/api/access/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
}

export function addAccessLine(projectId: string, text: string): Promise<AccessLine> {
  return request<AccessLine>(`/api/access/projects/${encodeURIComponent(projectId)}/lines`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
}

export function updateAccessLine(
  projectId: string,
  lineId: string,
  text: string,
): Promise<AccessLine> {
  return request<AccessLine>(
    `/api/access/projects/${encodeURIComponent(projectId)}/lines/${encodeURIComponent(lineId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    },
  );
}

export function deleteAccessLine(projectId: string, lineId: string): Promise<void> {
  return request<void>(
    `/api/access/projects/${encodeURIComponent(projectId)}/lines/${encodeURIComponent(lineId)}`,
    { method: 'DELETE' },
  );
}
