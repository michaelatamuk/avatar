import { request } from './http';
import type { ScanDocumentResult } from './scan';

export interface LookbookScan extends ScanDocumentResult {
  updated_intro?: boolean;
}

export interface LookbookLook {
  id: string;
  order: number;
  title: string;
  caption: string;
  pieces: string;
  prompt: string;
  image_id: string;
  image_url: string;
  image_generator: string;
  cutout_id?: string;
  cutout_url?: string;
  cutout_label?: string;
  cutout_note?: string;
  cutout_generator?: string;
  cutout_source?: string;
  cutout_created_at?: string;
}

export interface LookbookProject {
  id: string;
  title: string;
  season: string;
  intro: string;
  style: string;
  looks: LookbookLook[];
  scan?: LookbookScan | null;
  label: string;
  note: string;
  created_at: string;
  updated_at: string;
  page_url: string;
  export_url: string;
}

export function lookbookProjects(): Promise<{ projects: LookbookProject[] }> {
  return request<{ projects: LookbookProject[] }>('/api/lookbook/projects');
}

export function createLookbookProject(input: {
  title: string;
  season?: string;
  intro?: string;
  style?: string;
}): Promise<LookbookProject> {
  return request<LookbookProject>('/api/lookbook/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      season: input.season ?? '',
      intro: input.intro ?? '',
      style: input.style ?? 'cinematic',
    }),
  });
}

export function updateLookbookProject(
  projectId: string,
  input: { title?: string; season?: string; intro?: string; style?: string },
): Promise<LookbookProject> {
  return request<LookbookProject>(`/api/lookbook/projects/${encodeURIComponent(projectId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      season: input.season,
      intro: input.intro,
      style: input.style,
    }),
  });
}

export function deleteLookbookProject(projectId: string): Promise<void> {
  return request<void>(`/api/lookbook/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
}

export function scanLookbookProject(
  projectId: string,
  file: File,
  replace = false,
): Promise<LookbookProject> {
  const form = new FormData();
  form.append('file', file, file.name);
  form.append('replace', replace ? 'true' : 'false');
  return request<LookbookProject>(
    `/api/lookbook/projects/${encodeURIComponent(projectId)}/scan`,
    { method: 'POST', body: form },
  );
}

export function cutoutLookbookLook(
  projectId: string,
  lookId: string,
  file?: File,
): Promise<LookbookLook> {
  const form = new FormData();
  if (file) form.append('file', file, file.name);
  return request<LookbookLook>(
    `/api/lookbook/projects/${encodeURIComponent(projectId)}/looks/${encodeURIComponent(lookId)}/cutout`,
    { method: 'POST', body: form },
  );
}

export function tryonLookbookLook(
  projectId: string,
  lookId: string,
  garment: File,
  person?: File | null,
): Promise<LookbookLook> {
  const form = new FormData();
  form.append('garment', garment, garment.name);
  if (person) form.append('person', person, person.name);
  return request<LookbookLook>(
    `/api/lookbook/projects/${encodeURIComponent(projectId)}/looks/${encodeURIComponent(lookId)}/tryon`,
    { method: 'POST', body: form },
  );
}

export function addLookbookLook(
  projectId: string,
  input: { title: string; caption?: string; pieces?: string; prompt?: string },
): Promise<LookbookLook> {
  return request<LookbookLook>(`/api/lookbook/projects/${encodeURIComponent(projectId)}/looks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      caption: input.caption ?? '',
      pieces: input.pieces ?? '',
      prompt: input.prompt ?? '',
    }),
  });
}

export function updateLookbookLook(
  projectId: string,
  lookId: string,
  input: { title?: string; caption?: string; pieces?: string; prompt?: string },
): Promise<LookbookLook> {
  return request<LookbookLook>(
    `/api/lookbook/projects/${encodeURIComponent(projectId)}/looks/${encodeURIComponent(lookId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: input.title,
        caption: input.caption,
        pieces: input.pieces,
        prompt: input.prompt,
      }),
    },
  );
}

export function deleteLookbookLook(projectId: string, lookId: string): Promise<void> {
  return request<void>(
    `/api/lookbook/projects/${encodeURIComponent(projectId)}/looks/${encodeURIComponent(lookId)}`,
    { method: 'DELETE' },
  );
}

export function generateLookbookImage(projectId: string, lookId: string): Promise<LookbookLook> {
  return request<LookbookLook>(
    `/api/lookbook/projects/${encodeURIComponent(projectId)}/looks/${encodeURIComponent(lookId)}/image`,
    { method: 'POST' },
  );
}
