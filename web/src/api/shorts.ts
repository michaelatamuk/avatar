import { request } from './http';
import type { ScribeChapter, ScribeResult } from './scribe';
import type { DubJob } from './studios';

export interface ShortsClip {
  id: string;
  order: number;
  title: string;
  start_seconds: number;
  end_seconds: number;
  caption: string;
  rendered: boolean;
  render_url: string;
  render_bytes: number;
  rendered_at: string;
}

export interface ShortsSuggestion {
  id: string;
  order: number;
  title: string;
  start_seconds: number;
  end_seconds: number;
  caption: string;
}

export interface ShortsProject {
  id: string;
  title: string;
  media_url: string;
  media_media_type: string;
  duration_seconds: number;
  clips: ShortsClip[];
  transcript?: string;
  transcript_language?: string;
  suggestions?: ShortsSuggestion[];
  chapters?: ScribeChapter[];
  speakers?: string[];
  scribe?: ScribeResult | null;
  visual_analysis_note?: string;
  ffmpeg_available: boolean;
  label: string;
  note: string;
  created_at: string;
  updated_at: string;
  plan_url: string;
  srt_url: string;
}

export interface ShortsInfo {
  ffmpeg_available: boolean;
  media_types: string[];
  label: string;
  local_only: boolean;
  note: string;
}

export function shortsInfo(): Promise<ShortsInfo> {
  return request<ShortsInfo>('/api/shorts/info');
}

export function shortsProjects(): Promise<{ projects: ShortsProject[] }> {
  return request<{ projects: ShortsProject[] }>('/api/shorts/projects');
}

export function createShortsProject(input: {
  media: File;
  title?: string;
}): Promise<ShortsProject> {
  const form = new FormData();
  form.append('media', input.media, input.media.name);
  form.append('title', input.title ?? '');
  return request<ShortsProject>('/api/shorts/projects', { method: 'POST', body: form });
}

export function deleteShortsProject(projectId: string): Promise<void> {
  return request<void>(`/api/shorts/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
}

export function transcribeShortsProject(projectId: string): Promise<ShortsProject> {
  return request<ShortsProject>(
    `/api/shorts/projects/${encodeURIComponent(projectId)}/transcribe`,
    { method: 'POST' },
  );
}

export function analyzeShortsProject(projectId: string): Promise<ShortsProject> {
  return request<ShortsProject>(
    `/api/shorts/projects/${encodeURIComponent(projectId)}/analyze`,
    { method: 'POST' },
  );
}

export function scribeShortsProject(projectId: string): Promise<ShortsProject> {
  return request<ShortsProject>(
    `/api/shorts/projects/${encodeURIComponent(projectId)}/scribe`,
    { method: 'POST' },
  );
}

export function createShortsDubJob(
  projectId: string,
  targetLanguage: string,
): Promise<DubJob> {
  return request<DubJob>(
    `/api/shorts/projects/${encodeURIComponent(projectId)}/dub`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target_language: targetLanguage }),
    },
  );
}

export function shortsPackUrl(projectId: string): string {
  return `/api/shorts/projects/${encodeURIComponent(projectId)}/pack`;
}

export function importShortsSrtSuggestions(
  projectId: string,
  srt: string,
): Promise<ShortsProject> {
  return request<ShortsProject>(
    `/api/shorts/projects/${encodeURIComponent(projectId)}/suggestions/import-srt`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ srt }),
    },
  );
}

export function clearShortsSuggestions(projectId: string): Promise<ShortsProject> {
  return request<ShortsProject>(
    `/api/shorts/projects/${encodeURIComponent(projectId)}/suggestions`,
    { method: 'DELETE' },
  );
}

export function addShortsClip(
  projectId: string,
  input: {
    title: string;
    startSeconds: number;
    endSeconds: number;
    caption?: string;
    suggestionId?: string;
  },
): Promise<ShortsClip> {
  return request<ShortsClip>(
    `/api/shorts/projects/${encodeURIComponent(projectId)}/clips`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: input.title,
        start_seconds: input.startSeconds,
        end_seconds: input.endSeconds,
        caption: input.caption ?? '',
        suggestion_id: input.suggestionId ?? null,
      }),
    },
  );
}

export function updateShortsClip(
  projectId: string,
  clipId: string,
  input: { title?: string; startSeconds?: number; endSeconds?: number; caption?: string },
): Promise<ShortsClip> {
  return request<ShortsClip>(
    `/api/shorts/projects/${encodeURIComponent(projectId)}/clips/${encodeURIComponent(clipId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: input.title,
        start_seconds: input.startSeconds,
        end_seconds: input.endSeconds,
        caption: input.caption,
      }),
    },
  );
}

export function deleteShortsClip(projectId: string, clipId: string): Promise<void> {
  return request<void>(
    `/api/shorts/projects/${encodeURIComponent(projectId)}/clips/${encodeURIComponent(clipId)}`,
    { method: 'DELETE' },
  );
}

export function renderShortsClip(projectId: string, clipId: string): Promise<ShortsClip> {
  return request<ShortsClip>(
    `/api/shorts/projects/${encodeURIComponent(projectId)}/clips/${encodeURIComponent(clipId)}/render`,
    { method: 'POST' },
  );
}
