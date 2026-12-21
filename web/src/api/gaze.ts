import { request } from './http';

export interface GazeInfo {
  label: string;
  local_only: boolean;
  worker_required: boolean;
  available: boolean;
  needs_local_gaze_worker: boolean;
  worker?: Record<string, unknown>;
  optional_engine?: string;
  media_types?: string[];
  note: string;
  endpoints?: string[];
}

export interface GazeResult {
  id?: string;
  video_url?: string;
  label?: string;
  note?: string;
}

export function gazeInfo(): Promise<GazeInfo> {
  return request<GazeInfo>('/api/gaze/info');
}

export function createGazeClip(input: { media: File }): Promise<GazeResult> {
  const form = new FormData();
  form.append('media', input.media, input.media.name);
  return request<GazeResult>('/api/gaze/clips', { method: 'POST', body: form });
}
