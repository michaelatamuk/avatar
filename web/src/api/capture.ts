import { request } from './http';

export interface CapturePhoto {
  order: number;
  filename: string;
  stored_name: string;
  photo_url: string;
  bytes: number;
}

export interface CaptureReconstruction {
  space_id?: string;
  url: string;
  download_url: string;
  bytes: number;
  format: string;
  point_count: number;
  view_count: number;
  label: string;
  note: string;
  created_at: string;
}

export interface CaptureSpace {
  id: string;
  title: string;
  photo_count: number;
  photos: CapturePhoto[];
  label: string;
  note: string;
  created_at: string;
  page_url: string;
  reconstruction?: CaptureReconstruction;
}

export interface CaptureInfo {
  max_photos: number;
  label: string;
  local_only: boolean;
  photo_tour_fallback: boolean;
  reconstruction_available: boolean;
  reconstruction_label?: string;
  reconstruction_note?: string;
  note: string;
}

export function captureInfo(): Promise<CaptureInfo> {
  return request<CaptureInfo>('/api/capture/info');
}

export function captureSpaces(): Promise<{ spaces: CaptureSpace[] }> {
  return request<{ spaces: CaptureSpace[] }>('/api/capture/spaces');
}

export function createCaptureSpace(input: {
  title: string;
  photos: File[];
}): Promise<CaptureSpace> {
  const form = new FormData();
  form.append('title', input.title.trim());
  input.photos.forEach((photo) => form.append('photos', photo, photo.name));
  return request<CaptureSpace>('/api/capture/spaces', { method: 'POST', body: form });
}

export function reconstructCaptureSpace(spaceId: string): Promise<CaptureReconstruction> {
  return request<CaptureReconstruction>(`/api/capture/spaces/${encodeURIComponent(spaceId)}/reconstruct`, {
    method: 'POST',
  });
}
