import { request } from './http';

export interface RestylePreset {
  id: string;
  title: string;
  description: string;
}

export interface RestyleInfo {
  presets: RestylePreset[];
  ffmpeg_available: boolean;
  label: string;
  local_only: boolean;
  ai_generated: boolean;
  ai_available?: boolean;
  ai_note?: string;
  note: string;
}

export interface RestyleClip {
  id: string;
  preset: string;
  preset_title: string;
  filename: string;
  bytes: number;
  video_url: string;
  download_url: string;
  label: string;
  note: string;
  created_at: string;
}

export function restyleInfo(): Promise<RestyleInfo> {
  return request<RestyleInfo>('/api/restyle/presets');
}

export function createRestyleClip(input: { video: File; preset: string }): Promise<RestyleClip> {
  const form = new FormData();
  form.append('file', input.video, input.video.name);
  form.append('preset', input.preset);
  return request<RestyleClip>('/api/restyle/clips', { method: 'POST', body: form });
}

export function createAiRestyleClip(input: {
  video: File;
  prompt: string;
  strength?: number;
}): Promise<RestyleClip> {
  const form = new FormData();
  form.append('file', input.video, input.video.name);
  form.append('prompt', input.prompt);
  form.append('strength', String(input.strength ?? 0.35));
  return request<RestyleClip>('/api/restyle/clips/ai', { method: 'POST', body: form });
}
