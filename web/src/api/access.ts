import { request } from './http';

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
  label: string;
  note: string;
  created_at: string;
  updated_at: string;
  page_url: string;
  export_url: string;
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
