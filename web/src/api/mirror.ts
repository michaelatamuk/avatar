import { request } from './http';

export interface MirrorPair {
  pair: number[];
  motion_score: number;
  mean_diff: number;
  changed_ratio: number;
  changed_bbox: number[] | null;
}

export interface MirrorTracking {
  available?: boolean;
  error?: string;
  label?: string;
  method?: string;
  note?: string;
  face_detected?: boolean;
  frames_analyzed?: number;
  frames_with_face?: number;
  face_presence_ratio?: number;
  eye_contact_ratio?: number;
  smile_score?: number;
  blink_score?: number;
  jaw_open_score?: number;
  brow_score?: number;
  head?: { yaw: number; pitch: number; roll: number };
  hands_enabled?: boolean;
  hands_detected?: boolean;
  hand_presence_ratio?: number | null;
  max_hands_per_frame?: number;
  pose_enabled?: boolean;
  pose_detected?: boolean;
  pose_presence_ratio?: number;
  body_landmarks?: Record<string, number[]>;
}

export interface MirrorAnalysis {
  id: string;
  kind: 'image' | 'video';
  filename: string;
  size_bytes: number;
  width: number;
  height: number;
  mode?: string;
  frames_sampled: number;
  motion_score: number;
  motion_level: string;
  motion_regions: number[][];
  pairs?: MirrorPair[];
  tracking?: MirrorTracking | null;
  label: string;
  note: string;
  created_at: string;
}

export interface MirrorInfo {
  label: string;
  local_only: boolean;
  upload_images: boolean;
  upload_videos: boolean;
  tracking_available: boolean;
  worker?: Record<string, unknown>;
  note: string;
}

export function mirrorInfo(): Promise<MirrorInfo> {
  return request<MirrorInfo>('/api/mirror/info');
}

export function analyzeMirror(file: File): Promise<MirrorAnalysis> {
  const form = new FormData();
  form.append('file', file, file.name);
  return request<MirrorAnalysis>('/api/mirror/analyze', { method: 'POST', body: form });
}
