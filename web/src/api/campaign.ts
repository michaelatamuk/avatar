import { request } from './http';
import type { ScanDocumentResult } from './scan';
import type { SoundAttachment } from './sound';

export interface CampaignScan extends ScanDocumentResult {
  updated_key_message?: boolean;
}

export interface CampaignVariant {
  id: string;
  channel: string;
  channel_title: string;
  headline: string;
  body: string;
  cta: string;
  label: string;
  note: string;
}

export interface CampaignProject {
  id: string;
  title: string;
  product: string;
  audience: string;
  key_message: string;
  tone: string;
  tone_title: string;
  channels: string[];
  variants: CampaignVariant[];
  scan?: CampaignScan | null;
  sound?: SoundAttachment | null;
  sound_id?: string;
  sound_title?: string;
  sound_audio_url?: string;
  label: string;
  note: string;
  created_at: string;
  updated_at: string;
  page_url: string;
  export_url: string;
  json_url: string;
}

export function campaignProjects(): Promise<{ projects: CampaignProject[] }> {
  return request<{ projects: CampaignProject[] }>('/api/campaign/projects');
}

export function createCampaignProject(input: {
  title: string;
  product: string;
  audience?: string;
  keyMessage?: string;
  tone?: string;
  channels: string[];
}): Promise<CampaignProject> {
  return request<CampaignProject>('/api/campaign/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      product: input.product,
      audience: input.audience ?? '',
      key_message: input.keyMessage ?? '',
      tone: input.tone ?? 'warm',
      channels: input.channels,
    }),
  });
}

export function updateCampaignProject(
  projectId: string,
  input: {
    title?: string;
    product?: string;
    audience?: string;
    keyMessage?: string;
    tone?: string;
    channels?: string[];
  },
): Promise<CampaignProject> {
  return request<CampaignProject>(`/api/campaign/projects/${encodeURIComponent(projectId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      product: input.product,
      audience: input.audience,
      key_message: input.keyMessage,
      tone: input.tone,
      channels: input.channels,
    }),
  });
}

export function scanCampaignProject(
  projectId: string,
  file: File,
  replace = false,
): Promise<CampaignProject> {
  const form = new FormData();
  form.append('file', file, file.name);
  form.append('replace', replace ? 'true' : 'false');
  return request<CampaignProject>(
    `/api/campaign/projects/${encodeURIComponent(projectId)}/scan`,
    { method: 'POST', body: form },
  );
}

export function deleteCampaignProject(projectId: string): Promise<void> {
  return request<void>(`/api/campaign/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
}

export function attachCampaignSound(
  projectId: string,
  soundId: string,
): Promise<CampaignProject> {
  return request<CampaignProject>(
    `/api/campaign/projects/${encodeURIComponent(projectId)}/sound`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sound_id: soundId }),
    },
  );
}

export function clearCampaignSound(projectId: string): Promise<CampaignProject> {
  return request<CampaignProject>(
    `/api/campaign/projects/${encodeURIComponent(projectId)}/sound`,
    { method: 'DELETE' },
  );
}

export function generateCampaignCopy(projectId: string): Promise<CampaignProject> {
  return request<CampaignProject>(
    `/api/campaign/projects/${encodeURIComponent(projectId)}/generate`,
    { method: 'POST' },
  );
}
