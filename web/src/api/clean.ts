import { request } from './http';

export interface CleanMode {
  id: 'denoise' | 'vocals' | 'instrumental' | string;
  title: string;
  description: string;
}

export interface CleanWorker {
  worker_configured: boolean;
  worker_local: boolean;
  worker_clean_available: boolean;
  worker_model: string;
  worker_error: string | null;
}

export interface CleanInfo {
  modes: CleanMode[];
  label: string;
  local_only: boolean;
  worker: CleanWorker;
  note: string;
}

export interface CleanClip {
  id: string;
  title: string;
  mode: string;
  mode_title: string;
  original_bytes: number;
  bytes: number;
  duration_seconds: number;
  sample_rate: number;
  channels: number;
  generator: string;
  model: string;
  label: string;
  note: string;
  created_at: string;
  audio_url: string;
  original_url: string;
}

export function cleanInfo(): Promise<CleanInfo> {
  return request<CleanInfo>('/api/clean/info');
}

export function cleanClips(): Promise<{ clips: CleanClip[] }> {
  return request<{ clips: CleanClip[] }>('/api/clean/clips');
}

export function createCleanClip(input: { audio: File; mode: string }): Promise<CleanClip> {
  const form = new FormData();
  form.append('audio', input.audio, input.audio.name);
  form.append('mode', input.mode);
  return request<CleanClip>('/api/clean/clips', { method: 'POST', body: form });
}

export function deleteCleanClip(clipId: string): Promise<void> {
  return request<void>(`/api/clean/clips/${encodeURIComponent(clipId)}`, {
    method: 'DELETE',
  });
}

export async function downloadCleanClip(clip: { audio_url: string }): Promise<Blob> {
  const response = await fetch(`${clip.audio_url}?download=1`);
  if (!response.ok) throw new Error('Could not download this clip.');
  return response.blob();
}
