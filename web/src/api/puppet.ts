import { request } from './http';
import type { ScanDocumentResult } from './scan';
import type { ScribeResult } from './scribe';

export interface PuppetScan extends ScanDocumentResult {
  updated_notes?: boolean;
}

export interface PuppetCastMember {
  id: string;
  name: string;
  color: string;
  trait: string;
}

export interface PuppetScene {
  id: string;
  order: number;
  title: string;
  speaker_id: string;
  text: string;
  sound_effect: string;
  narration_ready?: boolean;
  narration_url?: string;
  narration_bytes?: number;
  narration_duration_seconds?: number;
  narration_note?: string;
  narration_label?: string;
}

export interface PuppetProject {
  id: string;
  title: string;
  moral: string;
  cast: PuppetCastMember[];
  scenes: PuppetScene[];
  notes?: string;
  scribe?: ScribeResult | null;
  scan?: PuppetScan | null;
  label: string;
  note: string;
  created_at: string;
  updated_at: string;
  page_url: string;
  export_url: string;
}

export const PUPPET_PRESETS: PuppetCastMember[] = [
  { id: 'fox', name: 'Rusty the Fox', color: '#d97706', trait: 'curious and quick' },
  { id: 'owl', name: 'Olive the Owl', color: '#6d28d9', trait: 'calm and wise' },
  { id: 'turtle', name: 'Toby the Turtle', color: '#15803d', trait: 'patient and kind' },
  { id: 'rabbit', name: 'Pip the Rabbit', color: '#db2777', trait: 'eager and friendly' },
  { id: 'star', name: 'Little Star', color: '#0369a1', trait: 'bright and helpful' },
];

export function puppetProjects(): Promise<{ projects: PuppetProject[] }> {
  return request<{ projects: PuppetProject[] }>('/api/puppet/projects');
}

export function createPuppetProject(input: {
  title: string;
  moral?: string;
  cast: string[];
}): Promise<PuppetProject> {
  return request<PuppetProject>('/api/puppet/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      moral: input.moral ?? '',
      cast: input.cast,
    }),
  });
}

export function updatePuppetProject(
  projectId: string,
  input: { title?: string; moral?: string },
): Promise<PuppetProject> {
  return request<PuppetProject>(`/api/puppet/projects/${encodeURIComponent(projectId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: input.title, moral: input.moral }),
  });
}

export function scribePuppetProject(projectId: string): Promise<PuppetProject> {
  return request<PuppetProject>(`/api/puppet/projects/${encodeURIComponent(projectId)}/scribe`, {
    method: 'POST',
  });
}

export function scanPuppetProject(
  projectId: string,
  file: File,
  replace = false,
): Promise<PuppetProject> {
  const form = new FormData();
  form.append('file', file, file.name);
  form.append('replace', replace ? 'true' : 'false');
  return request<PuppetProject>(
    `/api/puppet/projects/${encodeURIComponent(projectId)}/scan`,
    { method: 'POST', body: form },
  );
}

export function animatePuppetProject(projectId: string): Promise<PuppetProject> {
  return request<PuppetProject>(
    `/api/puppet/projects/${encodeURIComponent(projectId)}/animate`,
    { method: 'POST' },
  );
}

export function deletePuppetProject(projectId: string): Promise<void> {
  return request<void>(`/api/puppet/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
}

export function addPuppetScene(
  projectId: string,
  input: { title: string; speakerId?: string; text: string; soundEffect?: string },
): Promise<PuppetScene> {
  return request<PuppetScene>(`/api/puppet/projects/${encodeURIComponent(projectId)}/scenes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      speaker_id: input.speakerId ?? '',
      text: input.text,
      sound_effect: input.soundEffect ?? '',
    }),
  });
}

export function updatePuppetScene(
  projectId: string,
  sceneId: string,
  input: { title?: string; speakerId?: string; text?: string; soundEffect?: string },
): Promise<PuppetScene> {
  return request<PuppetScene>(
    `/api/puppet/projects/${encodeURIComponent(projectId)}/scenes/${encodeURIComponent(sceneId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: input.title,
        speaker_id: input.speakerId,
        text: input.text,
        sound_effect: input.soundEffect,
      }),
    },
  );
}

export function renderPuppetSceneNarration(
  projectId: string,
  sceneId: string,
  voiceId = 'default',
): Promise<PuppetScene> {
  return request<PuppetScene>(
    `/api/puppet/projects/${encodeURIComponent(projectId)}/scenes/${encodeURIComponent(sceneId)}/narration`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en', voice_id: voiceId || 'default' }),
    },
  );
}

export function deletePuppetScene(projectId: string, sceneId: string): Promise<void> {
  return request<void>(
    `/api/puppet/projects/${encodeURIComponent(projectId)}/scenes/${encodeURIComponent(sceneId)}`,
    { method: 'DELETE' },
  );
}
