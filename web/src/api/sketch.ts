import { request } from './http';

export interface SketchInfo {
  label: string;
  local_only: boolean;
  worker_required: boolean;
  available: boolean;
  preview_available: boolean;
  needs_local_sketch_worker: boolean;
  worker?: Record<string, unknown>;
  note: string;
  render_note: string;
}

export interface SketchPreview {
  id: string;
  filename: string;
  source_width: number;
  source_height: number;
  width: number;
  height: number;
  bytes: number;
  format: string;
  preview_url: string;
  download_url: string;
  label: string;
  note: string;
  local_only?: boolean;
  created_at: string;
}

export interface SketchRenderInput {
  sketch: File;
  prompt: string;
}

export interface SketchRenderResult {
  id?: string;
  filename?: string;
  prompt?: string;
  width?: number;
  height?: number;
  bytes?: number;
  image_url?: string;
  download_url?: string;
  label?: string;
  note?: string;
  local_only?: boolean;
  created_at?: string;
}

export function sketchInfo(): Promise<SketchInfo> {
  return request<SketchInfo>('/api/sketch/info');
}

export function previewSketch(image: File): Promise<SketchPreview> {
  const form = new FormData();
  form.append('image', image, image.name);
  return request<SketchPreview>('/api/sketch/preview', { method: 'POST', body: form });
}

export function renderSketch(input: SketchRenderInput): Promise<SketchRenderResult> {
  const form = new FormData();
  form.append('sketch', input.sketch, input.sketch.name);
  form.append('prompt', input.prompt);
  return request<SketchRenderResult>('/api/sketch/render', { method: 'POST', body: form });
}
