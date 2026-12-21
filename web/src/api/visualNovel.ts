import { request } from './http';
import type { ScanDocumentResult } from './scan';
import type { ScribeResult } from './scribe';

export interface VisualNovelScan extends ScanDocumentResult {
  updated_notes?: boolean;
}

export interface VisualNovelChoice {
  id: string;
  label: string;
  target_scene_id: string;
}

export interface VisualNovelScene {
  id: string;
  order: number;
  title: string;
  speaker: string;
  text: string;
  prompt: string;
  style: string;
  image_id: string;
  image_url: string;
  image_generator: string;
  narration_ready?: boolean;
  narration_url?: string;
  narration_label?: string;
  narration_note?: string;
  choices?: VisualNovelChoice[];
}

export interface VisualNovelProject {
  id: string;
  title: string;
  premise: string;
  style: string;
  scenes: VisualNovelScene[];
  notes?: string;
  scribe?: ScribeResult | null;
  scan?: VisualNovelScan | null;
  label: string;
  note: string;
  created_at: string;
  updated_at: string;
  page_url: string;
  export_url: string;
}

export function visualNovelProjects(): Promise<{ projects: VisualNovelProject[] }> {
  return request<{ projects: VisualNovelProject[] }>('/api/visual-novel/projects');
}

export function createVisualNovelProject(input: {
  title: string;
  premise?: string;
  style?: string;
}): Promise<VisualNovelProject> {
  return request<VisualNovelProject>('/api/visual-novel/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      premise: input.premise ?? '',
      style: input.style ?? 'watercolor',
    }),
  });
}

export function scribeVisualNovelProject(projectId: string): Promise<VisualNovelProject> {
  return request<VisualNovelProject>(
    `/api/visual-novel/projects/${encodeURIComponent(projectId)}/scribe`,
    { method: 'POST' },
  );
}

export function scanVisualNovelProject(
  projectId: string,
  file: File,
  replace = false,
): Promise<VisualNovelProject> {
  const form = new FormData();
  form.append('file', file, file.name);
  form.append('replace', replace ? 'true' : 'false');
  return request<VisualNovelProject>(
    `/api/visual-novel/projects/${encodeURIComponent(projectId)}/scan`,
    { method: 'POST', body: form },
  );
}

export function deleteVisualNovelProject(projectId: string): Promise<void> {
  return request<void>(`/api/visual-novel/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
}

export function addVisualNovelScene(
  projectId: string,
  input: { title?: string; speaker?: string; text?: string; prompt?: string },
): Promise<VisualNovelScene> {
  return request<VisualNovelScene>(
    `/api/visual-novel/projects/${encodeURIComponent(projectId)}/scenes`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: input.title ?? '',
        speaker: input.speaker ?? '',
        text: input.text ?? '',
        prompt: input.prompt ?? '',
      }),
    },
  );
}

export function updateVisualNovelScene(
  projectId: string,
  sceneId: string,
  input: {
    title?: string;
    speaker?: string;
    text?: string;
    prompt?: string;
    choices?: { label: string; target_scene_id: string }[];
  },
): Promise<VisualNovelScene> {
  return request<VisualNovelScene>(
    `/api/visual-novel/projects/${encodeURIComponent(projectId)}/scenes/${encodeURIComponent(sceneId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
}

export function deleteVisualNovelScene(projectId: string, sceneId: string): Promise<void> {
  return request<void>(
    `/api/visual-novel/projects/${encodeURIComponent(projectId)}/scenes/${encodeURIComponent(sceneId)}`,
    { method: 'DELETE' },
  );
}

export function generateVisualNovelSceneImage(
  projectId: string,
  sceneId: string,
): Promise<VisualNovelScene> {
  return request<VisualNovelScene>(
    `/api/visual-novel/projects/${encodeURIComponent(projectId)}/scenes/${encodeURIComponent(sceneId)}/image`,
    { method: 'POST' },
  );
}

export function narrateVisualNovelScene(
  projectId: string,
  sceneId: string,
  input?: { language?: string; voice_id?: string },
): Promise<VisualNovelScene> {
  return request<VisualNovelScene>(
    `/api/visual-novel/projects/${encodeURIComponent(projectId)}/scenes/${encodeURIComponent(sceneId)}/narration`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: input?.language ?? 'en', voice_id: input?.voice_id ?? 'default' }),
    },
  );
}
