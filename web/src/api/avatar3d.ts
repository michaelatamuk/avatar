import { request } from './http';

export interface Avatar3DInfo {
  label: string;
  local_only: boolean;
  worker_required: boolean;
  available: boolean;
  fallback_available?: boolean;
  sculpt_available: boolean;
  rigged_avatar_available: boolean;
  static_glb_available?: boolean;
  needs_local_sculpt_worker: boolean;
  needs_local_avatar3d_worker: boolean;
  worker?: Record<string, unknown>;
  worker_sculpt_available?: boolean;
  worker_avatar3d_available?: boolean;
  optional_engine?: string;
  viewer?: {
    available?: boolean;
    kind?: string;
    rigged_animation?: boolean;
    rigged_worker_available?: boolean;
    note?: string;
  };
  viewer_note: string;
  rigged_note: string;
  create_message?: string;
  note: string;
  endpoints?: string[];
}

export interface Avatar3DModel {
  id: string;
  created_at?: string;
  label: string;
  local_only?: boolean;
  format: string;
  media_type?: string;
  filename?: string;
  bytes?: number;
  width?: number;
  height?: number;
  sculpt_model_id?: string;
  sculpt_generator?: string;
  sculpt_model?: string;
  glb_url: string;
  download_url: string;
  preview_url?: string;
  original_url?: string;
  rigged: boolean;
  rigged_available?: boolean;
  rigged_note?: string;
  note?: string;
}

export function avatar3dInfo(): Promise<Avatar3DInfo> {
  return request<Avatar3DInfo>('/api/avatar-3d/info');
}

export function avatar3dModels(): Promise<{
  models: Avatar3DModel[];
  label?: string;
  local_only?: boolean;
  note?: string;
}> {
  return request('/api/avatar-3d/models');
}

export function createAvatar3dModel(image: File): Promise<Avatar3DModel> {
  const form = new FormData();
  form.append('image', image, image.name);
  return request<Avatar3DModel>('/api/avatar-3d/models', { method: 'POST', body: form });
}

export interface Avatar3DClip {
  id: string;
  filename?: string;
  prompt?: string;
  width?: number;
  height?: number;
  bytes?: number;
  format?: string;
  video_url: string;
  download_url: string;
  label: string;
  note: string;
  created_at?: string;
}

export function createAvatar3dClip(image: File, prompt = ''): Promise<Avatar3DClip> {
  const form = new FormData();
  form.append('image', image, image.name);
  if (prompt.trim()) form.append('prompt', prompt.trim());
  return request<Avatar3DClip>('/api/avatar-3d/clips', { method: 'POST', body: form });
}

export function avatar3dClips(): Promise<{ clips: Avatar3DClip[]; label?: string }> {
  return request<{ clips: Avatar3DClip[]; label?: string }>('/api/avatar-3d/clips');
}
