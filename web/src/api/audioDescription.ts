import { request } from './http';
import type { ScanDocumentResult } from './scan';
import type { ScribeResult } from './scribe';

export interface AudioDescriptionScan extends ScanDocumentResult {
  updated_notes?: boolean;
  updated_title?: boolean;
}

export interface AudioDescriptionCue {
  id: string;
  order: number;
  start_seconds: number;
  end_seconds: number;
  text: string;
}

export interface AudioDescriptionInfo {
  label: string;
  local_only: boolean;
  video_types: string[];
  ffmpeg_available: boolean;
  note: string;
}

export interface AudioDescriptionProject {
  id: string;
  title: string;
  video_filename: string;
  video_media_type: string;
  video_bytes: number;
  duration_seconds: number;
  cues: AudioDescriptionCue[];
  notes?: string;
  scan?: AudioDescriptionScan | null;
  scribe?: ScribeResult | null;
  draft_note?: string;
  label: string;
  note: string;
  narration_ready: boolean;
  narration_url: string;
  narration_bytes: number;
  narration_duration_seconds: number;
  narration_rendered_at: string;
  narration_language: string;
  narration_voice_id: string;
  narration_note: string;
  muxed_ready: boolean;
  muxed_url: string;
  muxed_bytes: number;
  muxed_rendered_at: string;
  muxed_note: string;
  created_at: string;
  updated_at: string;
  video_url: string;
  srt_url: string;
}

export function audioDescriptionInfo(): Promise<AudioDescriptionInfo> {
  return request<AudioDescriptionInfo>('/api/audio-description/info');
}

export function muxAudioDescriptionNarration(
  projectId: string,
): Promise<AudioDescriptionProject> {
  return request<AudioDescriptionProject>(
    `/api/audio-description/projects/${encodeURIComponent(projectId)}/mux`,
    { method: 'POST' },
  );
}

export function audioDescriptionProjects(): Promise<{ projects: AudioDescriptionProject[] }> {
  return request<{ projects: AudioDescriptionProject[] }>('/api/audio-description/projects');
}

export function audioDescriptionProject(projectId: string): Promise<AudioDescriptionProject> {
  return request<AudioDescriptionProject>(
    `/api/audio-description/projects/${encodeURIComponent(projectId)}`,
  );
}

export function createAudioDescriptionProject(input: {
  video: File;
  title?: string;
  durationSeconds?: number;
}): Promise<AudioDescriptionProject> {
  const form = new FormData();
  form.append('video', input.video, input.video.name);
  form.append('title', input.title ?? '');
  form.append('duration_seconds', String(input.durationSeconds ?? 0));
  return request<AudioDescriptionProject>('/api/audio-description/projects', {
    method: 'POST',
    body: form,
  });
}

export function updateAudioDescriptionProject(
  projectId: string,
  input: { title: string },
): Promise<AudioDescriptionProject> {
  return request<AudioDescriptionProject>(
    `/api/audio-description/projects/${encodeURIComponent(projectId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: input.title }),
    },
  );
}

export function scanAudioDescriptionProject(
  projectId: string,
  file: File,
  replace = false,
): Promise<AudioDescriptionProject> {
  const form = new FormData();
  form.append('file', file, file.name);
  form.append('replace', replace ? 'true' : 'false');
  return request<AudioDescriptionProject>(
    `/api/audio-description/projects/${encodeURIComponent(projectId)}/scan`,
    { method: 'POST', body: form },
  );
}

export function deleteAudioDescriptionProject(projectId: string): Promise<void> {
  return request<void>(`/api/audio-description/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
}

export function addAudioDescriptionCue(
  projectId: string,
  input: { startSeconds: number; endSeconds: number; text: string },
): Promise<AudioDescriptionCue> {
  return request<AudioDescriptionCue>(
    `/api/audio-description/projects/${encodeURIComponent(projectId)}/cues`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        start_seconds: input.startSeconds,
        end_seconds: input.endSeconds,
        text: input.text,
      }),
    },
  );
}

export function scribeAudioDescriptionProject(
  projectId: string,
): Promise<AudioDescriptionProject> {
  return request<AudioDescriptionProject>(
    `/api/audio-description/projects/${encodeURIComponent(projectId)}/scribe`,
    { method: 'POST' },
  );
}

export function draftAudioDescriptionCues(
  projectId: string,
): Promise<AudioDescriptionProject> {
  return request<AudioDescriptionProject>(
    `/api/audio-description/projects/${encodeURIComponent(projectId)}/draft-cues`,
    { method: 'POST' },
  );
}

export function importAudioDescriptionSrt(
  projectId: string,
  srt: string,
  append = true,
): Promise<AudioDescriptionProject> {
  return request<AudioDescriptionProject>(
    `/api/audio-description/projects/${encodeURIComponent(projectId)}/import-srt`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ srt, append }),
    },
  );
}

export function updateAudioDescriptionCue(
  projectId: string,
  cueId: string,
  input: { startSeconds: number; endSeconds: number; text: string },
): Promise<AudioDescriptionCue> {
  return request<AudioDescriptionCue>(
    `/api/audio-description/projects/${encodeURIComponent(projectId)}/cues/${encodeURIComponent(cueId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        start_seconds: input.startSeconds,
        end_seconds: input.endSeconds,
        text: input.text,
      }),
    },
  );
}

export function deleteAudioDescriptionCue(projectId: string, cueId: string): Promise<void> {
  return request<void>(
    `/api/audio-description/projects/${encodeURIComponent(projectId)}/cues/${encodeURIComponent(cueId)}`,
    { method: 'DELETE' },
  );
}

export function renderAudioDescriptionNarration(
  projectId: string,
  input: { language?: string; voiceId?: string } = {},
): Promise<AudioDescriptionProject> {
  // The voice is picked from the local voice worker presets; an unknown id falls back on the worker side.
  return request<AudioDescriptionProject>(
    `/api/audio-description/projects/${encodeURIComponent(projectId)}/narration`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language: input.language ?? 'en',
        voice_id: input.voiceId ?? 'default',
      }),
    },
  );
}
