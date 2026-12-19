import { ensureOk, jsonBody, request } from './http';

export interface SingStyle {
  id: string;
  title: string;
  description: string;
}

export interface SingVoice {
  id: string;
  title: string;
}

export interface SingWorker {
  worker_configured: boolean;
  worker_local: boolean;
  worker_sing_available: boolean;
  worker_model: string;
  worker_error: string | null;
}

export interface SingCatalog {
  styles: SingStyle[];
  voices: SingVoice[];
  label: string;
  local_only: boolean;
  worker: SingWorker;
  note: string;
}

export interface SingSong {
  id: string;
  title: string;
  style: string;
  style_title: string;
  voice: string;
  voice_title: string;
  lyrics: string;
  seconds: number;
  sample_rate: number;
  generator: 'worker-model' | 'local-demo' | string;
  model: string;
  label: string;
  note: string;
  persona_id: string;
  created_at: string;
  audio_url: string;
}

export function singCatalog(): Promise<SingCatalog> {
  return request<SingCatalog>('/api/sing/presets');
}

export function singSongs(): Promise<{ songs: SingSong[] }> {
  return request<{ songs: SingSong[] }>('/api/sing/songs');
}

export function createSingSong(input: {
  title?: string;
  style: string;
  voice: string;
  lyrics: string;
  personaId?: string;
}): Promise<SingSong> {
  return request<SingSong>('/api/sing/songs', {
    method: 'POST',
    ...jsonBody({
      title: input.title ?? '',
      style: input.style,
      voice: input.voice,
      lyrics: input.lyrics,
      persona_id: input.personaId ?? '',
    }),
  });
}

export function deleteSingSong(songId: string): Promise<void> {
  return request<void>(`/api/sing/songs/${encodeURIComponent(songId)}`, { method: 'DELETE' });
}

export async function singSongBlob(songId: string): Promise<Blob> {
  const response = await fetch(`/api/sing/songs/${encodeURIComponent(songId)}`);
  await ensureOk(response);
  return response.blob();
}

export async function createSingClip(songId: string, personaId: string): Promise<Blob> {
  const form = new FormData();
  form.append('persona_id', personaId);
  const response = await fetch(`/api/sing/songs/${encodeURIComponent(songId)}/clip`, {
    method: 'POST',
    body: form,
  });
  await ensureOk(response);
  return response.blob();
}
