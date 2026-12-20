import { request } from './http';

export interface ArchiveMode {
  id: 'restore' | 'upscale2' | 'upscale4' | string;
  title: string;
  description: string;
}

export interface ArchiveInfo {
  modes: ArchiveMode[];
  label: string;
  restore_labels: string[];
  local_only: boolean;
  note: string;
}

export interface ArchiveEntry {
  id: string;
  title: string;
  caption: string;
  date_label: string;
  people: string;
  memory: string;
  width: number;
  height: number;
  restored: boolean;
  restored_mode: string;
  restored_mode_title: string;
  restored_width: number;
  restored_height: number;
  restored_generator: string;
  restored_model: string;
  restored_label: string;
  restored_note: string;
  restored_at: string;
  created_at: string;
  original_url: string;
  restored_url: string;
  label: string;
  note: string;
  voice_ready?: boolean;
  voice_url?: string;
  voice_label?: string;
  voice_note?: string;
  voice_text?: string;
  voice_bytes?: number;
  living_ready?: boolean;
  living_url?: string;
  living_generator?: string;
  living_label?: string;
  living_note?: string;
  living_video_id?: string;
}

export function archiveInfo(): Promise<ArchiveInfo> {
  return request<ArchiveInfo>('/api/archive/info');
}

export function archiveEntries(): Promise<{ entries: ArchiveEntry[] }> {
  return request<{ entries: ArchiveEntry[] }>('/api/archive/entries');
}

export function createArchiveEntry(input: {
  image: File;
  caption?: string;
  dateLabel?: string;
  people?: string;
  memory?: string;
}): Promise<ArchiveEntry> {
  const form = new FormData();
  form.append('image', input.image, input.image.name);
  form.append('caption', input.caption ?? '');
  form.append('date_label', input.dateLabel ?? '');
  form.append('people', input.people ?? '');
  form.append('memory', input.memory ?? '');
  return request<ArchiveEntry>('/api/archive/entries', { method: 'POST', body: form });
}

export function restoreArchiveEntry(entryId: string, mode: string): Promise<ArchiveEntry> {
  return request<ArchiveEntry>(
    `/api/archive/entries/${encodeURIComponent(entryId)}/restore`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode }),
    },
  );
}

export function updateArchiveEntry(
  entryId: string,
  input: { caption?: string; dateLabel?: string; people?: string; memory?: string },
): Promise<ArchiveEntry> {
  return request<ArchiveEntry>(`/api/archive/entries/${encodeURIComponent(entryId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      caption: input.caption,
      date_label: input.dateLabel,
      people: input.people,
      memory: input.memory,
    }),
  });
}

export function deleteArchiveEntry(entryId: string): Promise<void> {
  return request<void>(`/api/archive/entries/${encodeURIComponent(entryId)}`, {
    method: 'DELETE',
  });
}

export function renderArchiveVoice(entryId: string, text = ''): Promise<ArchiveEntry> {
  return request<ArchiveEntry>(
    `/api/archive/entries/${encodeURIComponent(entryId)}/voice`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    },
  );
}

export function renderArchiveLivingPortrait(entryId: string): Promise<ArchiveEntry> {
  return request<ArchiveEntry>(
    `/api/archive/entries/${encodeURIComponent(entryId)}/living-portrait`,
    { method: 'POST' },
  );
}

export function archiveSlideshowUrl(format: 'html' | 'pdf'): string {
  return `/api/archive/slideshow?format=${format}`;
}

export function archiveJsonUrl(): string {
  return '/api/archive/export?format=json';
}

export function archiveCsvUrl(): string {
  return '/api/archive/export?format=csv';
}
