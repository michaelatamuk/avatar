import { request } from './http';

export interface SculptMode {
  id: 'turntable' | 'model' | string;
  title: string;
  description: string;
}

export interface SculptInfo {
  modes: SculptMode[];
  label: string;
  local_only: boolean;
  worker: {
    worker_configured: boolean;
    worker_local: boolean;
    worker_sculpt_available: boolean;
    worker_model: string;
    worker_error: string | null;
  };
  model_available: boolean;
  note: string;
}

export interface SculptModel {
  id: string;
  mode: string;
  mode_title: string;
  format: 'gif' | 'glb' | string;
  media_type: string;
  filename: string;
  bytes: number;
  width: number;
  height: number;
  frames: number;
  generator: string;
  model: string;
  label: string;
  note: string;
  created_at: string;
  download_url: string;
  original_url: string;
}

export function sculptInfo(): Promise<SculptInfo> {
  return request<SculptInfo>('/api/sculpt/info');
}

export function sculptModels(): Promise<{ models: SculptModel[] }> {
  return request<{ models: SculptModel[] }>('/api/sculpt/models');
}

export function createSculptModel(input: { image: File; mode: string }): Promise<SculptModel> {
  const form = new FormData();
  form.append('image', input.image, input.image.name);
  form.append('mode', input.mode);
  return request<SculptModel>('/api/sculpt/models', { method: 'POST', body: form });
}

export function deleteSculptModel(modelId: string): Promise<void> {
  return request<void>(`/api/sculpt/models/${encodeURIComponent(modelId)}`, {
    method: 'DELETE',
  });
}

export async function downloadSculptFile(model: SculptModel): Promise<Blob> {
  const response = await fetch(model.download_url);
  if (!response.ok) throw new Error('Could not download this file.');
  return response.blob();
}
