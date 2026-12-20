import { request } from './http';
import type { ScanDocumentResult } from './scan';
import type { ScribeResult } from './scribe';

export interface DocumentaryScan extends ScanDocumentResult {
  source_id?: string;
  source_title?: string;
  replaced?: boolean;
}

export interface DocumentarySource {
  id: string;
  order: number;
  title: string;
  kind: string;
  kind_title: string;
  date_label: string;
  transcript: string;
  label: string;
  note: string;
  created_at: string;
}

export interface DocumentaryChapter {
  id: string;
  order: number;
  title: string;
  narration: string;
  synthetic: boolean;
  label: string;
  source_id: string;
}

export interface DocumentaryProject {
  id: string;
  title: string;
  subject: string;
  intro: string;
  sources: DocumentarySource[];
  chapters: DocumentaryChapter[];
  scribe?: ScribeResult | null;
  scan?: DocumentaryScan | null;
  label: string;
  note: string;
  created_at: string;
  updated_at: string;
  page_url: string;
  export_url: string;
}

export function documentaryProjects(): Promise<{ projects: DocumentaryProject[] }> {
  return request<{ projects: DocumentaryProject[] }>('/api/documentary/projects');
}

export function createDocumentaryProject(input: {
  title: string;
  subject?: string;
  intro?: string;
}): Promise<DocumentaryProject> {
  return request<DocumentaryProject>('/api/documentary/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      subject: input.subject ?? '',
      intro: input.intro ?? '',
    }),
  });
}

export function updateDocumentaryProject(
  projectId: string,
  input: { title?: string; subject?: string; intro?: string },
): Promise<DocumentaryProject> {
  return request<DocumentaryProject>(
    `/api/documentary/projects/${encodeURIComponent(projectId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: input.title,
        subject: input.subject,
        intro: input.intro,
      }),
    },
  );
}

export function scribeDocumentaryProject(projectId: string): Promise<DocumentaryProject> {
  return request<DocumentaryProject>(
    `/api/documentary/projects/${encodeURIComponent(projectId)}/scribe`,
    { method: 'POST' },
  );
}

export function scanDocumentaryProject(
  projectId: string,
  file: File,
  replace = false,
): Promise<DocumentaryProject> {
  const form = new FormData();
  form.append('file', file, file.name);
  form.append('replace', replace ? 'true' : 'false');
  return request<DocumentaryProject>(
    `/api/documentary/projects/${encodeURIComponent(projectId)}/scan`,
    { method: 'POST', body: form },
  );
}

export function deleteDocumentaryProject(projectId: string): Promise<void> {
  return request<void>(`/api/documentary/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
}

export function addDocumentarySource(
  projectId: string,
  input: { title: string; kind: string; dateLabel?: string; transcript?: string },
): Promise<DocumentarySource> {
  return request<DocumentarySource>(
    `/api/documentary/projects/${encodeURIComponent(projectId)}/sources`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: input.title,
        kind: input.kind,
        date_label: input.dateLabel ?? '',
        transcript: input.transcript ?? '',
      }),
    },
  );
}

export function updateDocumentarySource(
  projectId: string,
  sourceId: string,
  input: { title?: string; kind?: string; dateLabel?: string; transcript?: string },
): Promise<DocumentarySource> {
  return request<DocumentarySource>(
    `/api/documentary/projects/${encodeURIComponent(projectId)}/sources/${encodeURIComponent(sourceId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: input.title,
        kind: input.kind,
        date_label: input.dateLabel,
        transcript: input.transcript,
      }),
    },
  );
}

export function deleteDocumentarySource(projectId: string, sourceId: string): Promise<void> {
  return request<void>(
    `/api/documentary/projects/${encodeURIComponent(projectId)}/sources/${encodeURIComponent(sourceId)}`,
    { method: 'DELETE' },
  );
}

export function addDocumentaryChapter(
  projectId: string,
  input: { title: string; narration?: string; synthetic?: boolean; sourceId?: string },
): Promise<DocumentaryChapter> {
  return request<DocumentaryChapter>(
    `/api/documentary/projects/${encodeURIComponent(projectId)}/chapters`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: input.title,
        narration: input.narration ?? '',
        synthetic: Boolean(input.synthetic),
        source_id: input.sourceId ?? '',
      }),
    },
  );
}

export function updateDocumentaryChapter(
  projectId: string,
  chapterId: string,
  input: { title?: string; narration?: string; synthetic?: boolean; sourceId?: string },
): Promise<DocumentaryChapter> {
  return request<DocumentaryChapter>(
    `/api/documentary/projects/${encodeURIComponent(projectId)}/chapters/${encodeURIComponent(chapterId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: input.title,
        narration: input.narration,
        synthetic: input.synthetic,
        source_id: input.sourceId,
      }),
    },
  );
}

export function deleteDocumentaryChapter(projectId: string, chapterId: string): Promise<void> {
  return request<void>(
    `/api/documentary/projects/${encodeURIComponent(projectId)}/chapters/${encodeURIComponent(chapterId)}`,
    { method: 'DELETE' },
  );
}
