import { request } from './http';

export interface EraseInfo {
  label: string;
  local_only: boolean;
  worker_required: boolean;
  available: boolean;
  needs_local_erase_worker: boolean;
  worker?: Record<string, unknown>;
  note: string;
  endpoints?: string[];
}

export interface EraseResult {
  id?: string;
  filename?: string;
  width?: number;
  height?: number;
  bytes?: number;
  image_url?: string;
  download_url?: string;
  video_url?: string;
  label?: string;
  note?: string;
}

export function eraseInfo(): Promise<EraseInfo> {
  return request<EraseInfo>('/api/erase/info');
}

export function createEraseImage(input: {
  image: File;
  mask?: File | null;
  prompt?: string;
}): Promise<EraseResult> {
  const form = new FormData();
  form.append('image', input.image, input.image.name);
  if (input.mask) form.append('mask', input.mask, input.mask.name);
  if (input.prompt) form.append('prompt', input.prompt);
  return request<EraseResult>('/api/erase/images', { method: 'POST', body: form });
}

export function createEraseVideo(input: {
  video: File;
  mask?: File | null;
  prompt?: string;
}): Promise<EraseResult> {
  const form = new FormData();
  form.append('video', input.video, input.video.name);
  if (input.mask) form.append('mask', input.mask, input.mask.name);
  if (input.prompt) form.append('prompt', input.prompt);
  return request<EraseResult>('/api/erase/videos', { method: 'POST', body: form });
}
