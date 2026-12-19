import { ensureOk, request } from './http';

export interface LookWorker {
  worker_configured: boolean;
  worker_local: boolean;
  worker_vision_available: boolean;
  worker_model: string;
  worker_error: string | null;
}

export interface LookInfo {
  local_only: boolean;
  label: string;
  worker: LookWorker;
  local_endpoint: boolean;
  local_model: string;
  note: string;
}

export interface LookSession {
  id: string;
  kind?: 'photo' | 'video' | string;
  question: string;
  answer: string;
  source: 'worker-model' | 'local-vision' | 'local-demo' | string;
  model: string;
  label: string;
  note: string;
  persona_id: string;
  persona_name?: string;
  width: number;
  height: number;
  created_at: string;
  image_url: string;
  video_url?: string;
  media_type?: string;
}

export function lookInfo(): Promise<LookInfo> {
  return request<LookInfo>('/api/look/info');
}

export function lookSessions(): Promise<{ sessions: LookSession[] }> {
  return request<{ sessions: LookSession[] }>('/api/look/sessions');
}

export function createLookSession(input: {
  question: string;
  personaId?: string;
  picturePersonaId?: string;
  image?: File | null;
}): Promise<LookSession> {
  const form = new FormData();
  form.append('question', input.question);
  if (input.personaId) form.append('persona_id', input.personaId);
  if (input.picturePersonaId) form.append('picture_persona_id', input.picturePersonaId);
  if (input.image) form.append('image', input.image, input.image.name);
  return request<LookSession>('/api/look/sessions', { method: 'POST', body: form });
}

export function createLookVideoSession(input: {
  question: string;
  personaId?: string;
  video: File;
}): Promise<LookSession> {
  const form = new FormData();
  form.append('question', input.question);
  if (input.personaId) form.append('persona_id', input.personaId);
  form.append('video', input.video, input.video.name);
  return request<LookSession>('/api/look/videos', { method: 'POST', body: form });
}

export function deleteLookSession(sessionId: string): Promise<void> {
  return request<void>(`/api/look/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
}

export async function lookImageBlob(sessionId: string): Promise<Blob> {
  const response = await fetch(`/api/look/sessions/${encodeURIComponent(sessionId)}/image`);
  await ensureOk(response);
  return response.blob();
}
