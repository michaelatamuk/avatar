import { ensureOk, request } from './http';

export interface CutoutMode {
  id: string;
  title: string;
  description: string;
}

export interface CutoutWorker {
  worker_configured: boolean;
  worker_local: boolean;
  worker_cutout_available: boolean;
  worker_model: string;
  worker_error: string | null;
}

export interface CutoutInfo {
  modes: CutoutMode[];
  label: string;
  local_only: boolean;
  worker: CutoutWorker;
  note: string;
}

export interface CutoutImage {
  id: string;
  mode: string;
  mode_title: string;
  original_width: number;
  original_height: number;
  width: number;
  height: number;
  generator: 'worker-model' | 'local-demo' | string;
  model: string;
  label: string;
  note: string;
  created_at: string;
  image_url: string;
  original_url: string;
}

export function cutoutInfo(): Promise<CutoutInfo> {
  return request<CutoutInfo>('/api/cutout/info');
}

export function cutoutImages(): Promise<{ images: CutoutImage[] }> {
  return request<{ images: CutoutImage[] }>('/api/cutout/images');
}

export function createCutoutImage(image: File): Promise<CutoutImage> {
  const form = new FormData();
  form.append('image', image, image.name);
  return request<CutoutImage>('/api/cutout/images', { method: 'POST', body: form });
}

export function deleteCutoutImage(imageId: string): Promise<void> {
  return request<void>(`/api/cutout/images/${encodeURIComponent(imageId)}`, { method: 'DELETE' });
}

export async function cutoutImageBlob(imageId: string): Promise<Blob> {
  const response = await fetch(`/api/cutout/images/${encodeURIComponent(imageId)}`);
  await ensureOk(response);
  return response.blob();
}
