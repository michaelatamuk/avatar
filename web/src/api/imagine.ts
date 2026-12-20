import { ensureOk, request } from './http';

export interface ImagineStyle {
  id: string;
  title: string;
}

export interface ImagineAspect {
  id: string;
  width: number;
  height: number;
}

export interface ImagineWorker {
  worker_configured: boolean;
  worker_local: boolean;
  worker_image_available: boolean;
  worker_model: string;
  worker_error: string | null;
}

export interface ImagineCatalog {
  styles: ImagineStyle[];
  aspects: ImagineAspect[];
  label: string;
  local_only: boolean;
  worker: ImagineWorker;
  note: string;
  edit_available?: boolean;
  edit_note?: string;
}

export interface ImagineImage {
  id: string;
  mode?: 'create' | 'edit' | string;
  prompt: string;
  style: string;
  style_title: string;
  aspect: string;
  width: number;
  height: number;
  generator: 'worker-model' | 'local-demo' | string;
  model: string;
  label: string;
  note: string;
  persona_id: string;
  reference_used: boolean;
  created_at: string;
  image_url: string;
}

export function imagineCatalog(): Promise<ImagineCatalog> {
  return request<ImagineCatalog>('/api/imagine/styles');
}

export function imagineImages(): Promise<{ images: ImagineImage[] }> {
  return request<{ images: ImagineImage[] }>('/api/imagine/images');
}

export function createImagineImage(input: {
  prompt: string;
  style: string;
  aspect: string;
  personaId?: string;
  reference?: File | null;
}): Promise<ImagineImage> {
  const form = new FormData();
  form.append('prompt', input.prompt);
  form.append('style', input.style);
  form.append('aspect', input.aspect);
  if (input.personaId) form.append('persona_id', input.personaId);
  if (input.reference) form.append('reference', input.reference, input.reference.name);
  return request<ImagineImage>('/api/imagine/images', { method: 'POST', body: form });
}

export function editImagineImage(input: {
  image: File;
  instruction: string;
  strength: number;
}): Promise<ImagineImage> {
  const form = new FormData();
  form.append('image', input.image, input.image.name);
  form.append('instruction', input.instruction);
  form.append('strength', String(input.strength));
  return request<ImagineImage>('/api/imagine/images/edit', { method: 'POST', body: form });
}

export function enhanceImagineImage(
  imageId: string,
  mode = 'upscale2',
): Promise<ImagineImage> {
  return request<ImagineImage>(
    `/api/imagine/images/${encodeURIComponent(imageId)}/enhance?mode=${encodeURIComponent(mode)}`,
    { method: 'POST' },
  );
}

export function deleteImagineImage(imageId: string): Promise<void> {
  return request<void>(`/api/imagine/images/${encodeURIComponent(imageId)}`, {
    method: 'DELETE',
  });
}

export async function imagineImageBlob(imageId: string): Promise<Blob> {
  const response = await fetch(`/api/imagine/images/${encodeURIComponent(imageId)}`);
  await ensureOk(response);
  return response.blob();
}
