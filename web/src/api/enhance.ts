import { ensureOk, request } from './http';

export interface EnhanceMode {
  id: string;
  title: string;
  description: string;
}

export interface EnhanceWorker {
  worker_configured: boolean;
  worker_local: boolean;
  worker_enhance_available: boolean;
  worker_model: string;
  worker_error: string | null;
}

export interface EnhanceCatalog {
  modes: EnhanceMode[];
  label: string;
  local_only: boolean;
  worker: EnhanceWorker;
  note: string;
}

export interface EnhanceImage {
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

export function enhanceCatalog(): Promise<EnhanceCatalog> {
  return request<EnhanceCatalog>('/api/enhance/presets');
}

export function enhanceImages(): Promise<{ images: EnhanceImage[] }> {
  return request<{ images: EnhanceImage[] }>('/api/enhance/images');
}

export function createEnhanceImage(input: { image: File; mode: string }): Promise<EnhanceImage> {
  const form = new FormData();
  form.append('image', input.image, input.image.name);
  form.append('mode', input.mode);
  return request<EnhanceImage>('/api/enhance/images', { method: 'POST', body: form });
}

export function deleteEnhanceImage(imageId: string): Promise<void> {
  return request<void>(`/api/enhance/images/${encodeURIComponent(imageId)}`, {
    method: 'DELETE',
  });
}

export async function enhanceImageBlob(imageId: string): Promise<Blob> {
  const response = await fetch(`/api/enhance/images/${encodeURIComponent(imageId)}`);
  await ensureOk(response);
  return response.blob();
}
