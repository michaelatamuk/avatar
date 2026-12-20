import { request } from './http';

export interface VectorIconInfo {
  id: string;
  title: string;
  keywords: string[];
}

export interface VectorStyleOption {
  id: string;
  title: string;
  description?: string;
}

export interface VectorPaletteInfo {
  id: string;
  title: string;
  colors?: Record<string, string>;
}

export interface VectorIconsInfo {
  icons: VectorIconInfo[];
  styles: VectorStyleOption[];
  palettes: VectorPaletteInfo[];
  defaults: { style: string; palette: string; size: number };
  label: string;
  local_only: boolean;
  worker_required: boolean;
  note: string;
}

export interface VectorRenderInput {
  prompt: string;
  style: string;
  palette?: string;
  size?: number;
}

export interface VectorRenderResult {
  svg: string;
  icon: string;
  title: string;
  prompt: string;
  style: string;
  palette: string;
  palette_title: string;
  size: number;
  fallback: boolean;
  seed: string;
  label: string;
  note: string;
}

export function vectorIcons(): Promise<VectorIconsInfo> {
  return request<VectorIconsInfo>('/api/vector/icons');
}

export function renderVector(input: VectorRenderInput): Promise<VectorRenderResult> {
  return request<VectorRenderResult>('/api/vector/render', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}
