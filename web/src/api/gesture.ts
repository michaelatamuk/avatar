import { request } from './http';

export interface GestureInfo {
  label: string;
  local_only: boolean;
  available: boolean;
  needs_local_gesture_worker: boolean;
  worker?: Record<string, unknown>;
  note: string;
}

export interface GestureClip {
  id: string;
  filename: string;
  audio_provided: boolean;
  video_url: string;
  bytes: number;
  label: string;
  note: string;
  created_at: string;
}

export function gestureInfo(): Promise<GestureInfo> {
  return request<GestureInfo>('/api/gesture/info');
}

export function createGestureClip(input: { photo: File; audio?: File | null }): Promise<GestureClip> {
  const form = new FormData();
  form.append('photo', input.photo, input.photo.name);
  if (input.audio) form.append('audio', input.audio, input.audio.name);
  return request<GestureClip>('/api/gesture/clips', { method: 'POST', body: form });
}
