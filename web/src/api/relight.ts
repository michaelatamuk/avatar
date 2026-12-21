import { request } from './http';

export interface RelightPreset {
  id: string;
  title: string;
  description: string;
}

export interface RelightInfo {
  presets: RelightPreset[];
  label: string;
  local_only: boolean;
  worker_required: boolean;
  available: boolean;
  neural_available?: boolean;
  optional_engine?: string;
  note: string;
}

export interface RelightRecord {
  id: string;
  preset: string;
  preset_title: string;
  filename: string;
  source_width?: number;
  source_height?: number;
  width: number;
  height: number;
  bytes: number;
  format: string;
  image_url: string;
  download_url: string;
  method?: string;
  prompt?: string;
  label: string;
  note: string;
  local_only?: boolean;
  created_at: string;
}

export function relightPresets(): Promise<RelightInfo> {
  return request<RelightInfo>('/api/relight/presets');
}

export function createRelightImage(input: {
  image: File;
  preset: string;
  prompt?: string;
}): Promise<RelightRecord> {
  const form = new FormData();
  form.append('image', input.image, input.image.name);
  form.append('preset', input.preset);
  if (input.prompt) form.append('prompt', input.prompt);
  return request<RelightRecord>('/api/relight/images', { method: 'POST', body: form });
}
