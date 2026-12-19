import { ensureOk, request } from './http';

export interface AnimateMotion {
  id: string;
  title: string;
  description: string;
}

export interface AnimateAspect {
  id: string;
  width: number;
  height: number;
}

export interface AnimateWorker {
  worker_configured: boolean;
  worker_local: boolean;
  worker_animate_available: boolean;
  worker_model: string;
  worker_error: string | null;
}

export interface AnimateCatalog {
  motions: AnimateMotion[];
  aspects: AnimateAspect[];
  label: string;
  local_only: boolean;
  seconds: number;
  fps: number;
  worker: AnimateWorker;
  note: string;
}

export interface AnimateVideo {
  id: string;
  motion: string;
  motion_title: string;
  aspect: string;
  width: number;
  height: number;
  seconds: number;
  fps: number;
  frames: number;
  format: 'mp4' | 'gif' | string;
  generator: 'worker-model' | 'local-demo' | string;
  model: string;
  label: string;
  note: string;
  persona_id: string;
  reference_used: boolean;
  created_at: string;
  video_url: string;
}

export function animateCatalog(): Promise<AnimateCatalog> {
  return request<AnimateCatalog>('/api/animate/presets');
}

export function animateVideos(): Promise<{ videos: AnimateVideo[] }> {
  return request<{ videos: AnimateVideo[] }>('/api/animate/videos');
}

export function createAnimateVideo(input: {
  motion: string;
  aspect: string;
  personaId?: string;
  reference?: File | null;
}): Promise<AnimateVideo> {
  const form = new FormData();
  form.append('motion', input.motion);
  form.append('aspect', input.aspect);
  if (input.personaId) form.append('persona_id', input.personaId);
  if (input.reference) form.append('reference', input.reference, input.reference.name);
  return request<AnimateVideo>('/api/animate/videos', { method: 'POST', body: form });
}

export function deleteAnimateVideo(videoId: string): Promise<void> {
  return request<void>(`/api/animate/videos/${encodeURIComponent(videoId)}`, {
    method: 'DELETE',
  });
}

export async function animateVideoBlob(videoId: string): Promise<Blob> {
  const response = await fetch(`/api/animate/videos/${encodeURIComponent(videoId)}`);
  await ensureOk(response);
  return response.blob();
}
