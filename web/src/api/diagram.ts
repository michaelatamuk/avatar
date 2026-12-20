import { request, requestBlob } from './http';

export interface DiagramPalette {
  id: string;
  title: string;
  background?: string;
  surface?: string;
  border?: string;
  text?: string;
  muted?: string;
  accent?: string;
  edge?: string;
  root_fill?: string;
  root_text?: string;
}

export interface DiagramPresets {
  presets: DiagramPalette[];
  styles?: DiagramPalette[];
  default: string;
  kinds: string[];
  formats: string[];
  label: string;
  local_only: boolean;
  worker_required: boolean;
  note: string;
}

export interface DiagramNode {
  id: string;
  label: string;
  kind: string;
  parent: string | null;
  depth: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DiagramEdge {
  from: string;
  to: string;
  kind?: string;
}

export interface DiagramRenderInput {
  title: string;
  outline: string;
  style: string;
}

export interface DiagramResult {
  svg: string;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  title: string;
  style: string;
  style_title: string;
  kind: string;
  node_count: number;
  edge_count: number;
  label: string;
  note: string;
}

export type DiagramExportFormat = 'svg' | 'html' | 'json';

export function diagramPresets(): Promise<DiagramPresets> {
  return request<DiagramPresets>('/api/diagram/presets');
}

export function renderDiagram(input: DiagramRenderInput): Promise<DiagramResult> {
  return request<DiagramResult>('/api/diagram/render', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export async function exportDiagram(
  input: DiagramRenderInput,
  format: DiagramExportFormat,
): Promise<Blob> {
  const response = await requestBlob('/api/diagram/export', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...input, format }),
  });
  return response.blob();
}
