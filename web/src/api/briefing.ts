import { request } from './http';
import type { ScanDocumentResult } from './scan';
import type { ScribeResult } from './scribe';

export interface BriefingAnalysis {
  summary: string[];
  decisions: string[];
  actions: string[];
  questions: string[];
  line_count: number;
  method: string;
  label: string;
}

export interface BriefingProject {
  id: string;
  title: string;
  source_label: string;
  transcript: string;
  analysis: BriefingAnalysis | null;
  scribe?: ScribeResult | null;
  scan?: ScanDocumentResult | null;
  label: string;
  note: string;
  created_at: string;
  updated_at: string;
  page_url: string;
  export_url: string;
  json_url: string;
}

export function briefingProjects(): Promise<{ projects: BriefingProject[] }> {
  return request<{ projects: BriefingProject[] }>('/api/briefing/projects');
}

export function createBriefingProject(input: {
  title: string;
  transcript?: string;
  sourceLabel?: string;
}): Promise<BriefingProject> {
  return request<BriefingProject>('/api/briefing/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      transcript: input.transcript ?? '',
      source_label: input.sourceLabel ?? '',
    }),
  });
}

export function deleteBriefingProject(projectId: string): Promise<void> {
  return request<void>(`/api/briefing/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
}

export function transcribeBriefingProject(
  projectId: string,
  file: File,
): Promise<BriefingProject> {
  const form = new FormData();
  form.append('file', file, file.name);
  return request<BriefingProject>(
    `/api/briefing/projects/${encodeURIComponent(projectId)}/transcribe`,
    { method: 'POST', body: form },
  );
}

export function updateBriefingProject(
  projectId: string,
  input: { title?: string; sourceLabel?: string; transcript?: string },
): Promise<BriefingProject> {
  return request<BriefingProject>(`/api/briefing/projects/${encodeURIComponent(projectId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      source_label: input.sourceLabel,
      transcript: input.transcript,
    }),
  });
}

export function analyzeBriefingProject(projectId: string): Promise<BriefingProject> {
  return request<BriefingProject>(
    `/api/briefing/projects/${encodeURIComponent(projectId)}/analyze`,
    { method: 'POST' },
  );
}

export function scribeBriefingProject(projectId: string): Promise<BriefingProject> {
  return request<BriefingProject>(
    `/api/briefing/projects/${encodeURIComponent(projectId)}/scribe`,
    { method: 'POST' },
  );
}

export function scanBriefingProject(
  projectId: string,
  file: File,
  replace = false,
): Promise<BriefingProject> {
  const form = new FormData();
  form.append('file', file, file.name);
  form.append('replace', replace ? 'true' : 'false');
  return request<BriefingProject>(
    `/api/briefing/projects/${encodeURIComponent(projectId)}/scan`,
    { method: 'POST', body: form },
  );
}
