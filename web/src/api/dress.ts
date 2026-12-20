import { request } from './http';

export interface DressInfo {
  label: string;
  local_only: boolean;
  available: boolean;
  needs_local_tryon_worker: boolean;
  worker?: Record<string, unknown>;
  note: string;
}

export interface DressTryOn {
  id: string;
  image_url?: string;
  label: string;
  note: string;
  created_at?: string;
}

export function dressInfo(): Promise<DressInfo> {
  return request<DressInfo>('/api/dress/info');
}

export function createDressTryOn(input: { person: File; garment: File }): Promise<DressTryOn> {
  const form = new FormData();
  form.append('person', input.person, input.person.name);
  form.append('garment', input.garment, input.garment.name);
  return request<DressTryOn>('/api/dress/tryons', { method: 'POST', body: form });
}
