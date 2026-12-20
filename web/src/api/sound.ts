import { ensureOk, jsonBody, request } from './http';

export interface SoundPreset {
  id: string;
  title: string;
  description: string;
  prompt: string;
}

export interface SoundWorker {
  worker_configured: boolean;
  worker_local: boolean;
  worker_sound_available: boolean;
  worker_model: string;
  worker_error: string | null;
}

export interface SoundCatalog {
  presets: SoundPreset[];
  durations: number[];
  label: string;
  local_only: boolean;
  worker: SoundWorker;
  note: string;
}

export interface SoundClip {
  id: string;
  title: string;
  prompt: string;
  preset: string;
  preset_title: string;
  duration: number;
  sample_rate: number;
  generator: 'worker-model' | 'local-demo' | string;
  model: string;
  label: string;
  note: string;
  created_at: string;
  audio_url: string;
}

export interface SoundAttachment {
  id: string;
  sound_id?: string;
  title: string;
  prompt?: string;
  preset?: string;
  preset_title?: string;
  duration?: number;
  sample_rate?: number;
  generator?: string;
  model?: string;
  label?: string;
  note?: string;
  created_at?: string;
  attached_at?: string;
  audio_url: string;
}

export function soundCatalog(): Promise<SoundCatalog> {
  return request<SoundCatalog>('/api/sound/presets');
}

export function soundClips(): Promise<{ clips: SoundClip[] }> {
  return request<{ clips: SoundClip[] }>('/api/sound/clips');
}

export function createSoundClip(input: {
  title?: string;
  prompt: string;
  preset?: string;
  duration: number;
}): Promise<SoundClip> {
  return request<SoundClip>('/api/sound/clips', {
    method: 'POST',
    ...jsonBody({
      title: input.title ?? '',
      prompt: input.prompt,
      preset: input.preset ?? '',
      duration: input.duration,
    }),
  });
}

export function deleteSoundClip(clipId: string): Promise<void> {
  return request<void>(`/api/sound/clips/${encodeURIComponent(clipId)}`, { method: 'DELETE' });
}

export async function soundClipBlob(clipId: string): Promise<Blob> {
  const response = await fetch(`/api/sound/clips/${encodeURIComponent(clipId)}`);
  await ensureOk(response);
  return response.blob();
}
