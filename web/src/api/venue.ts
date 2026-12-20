import { request } from './http';
import type { ScanDocumentResult } from './scan';
import type { SoundAttachment } from './sound';

export interface VenueSpot {
  id: string;
  order: number;
  title: string;
  caption: string;
  prompt: string;
  image_id: string;
  image_url: string;
  image_generator: string;
  narration_ready: boolean;
  narration_url: string;
  narration_bytes: number;
  narration_duration_seconds: number;
  narration_note: string;
  narration_label: string;
  ambience?: SoundAttachment | null;
  ambience_sound_id?: string;
  ambience_title?: string;
  ambience_audio_url?: string;
}

export interface VenueProject {
  id: string;
  title: string;
  place: string;
  intro: string;
  access_note: string;
  style: string;
  spots: VenueSpot[];
  scan?: ScanDocumentResult | null;
  ambience?: SoundAttachment | null;
  ambience_sound_id?: string;
  ambience_title?: string;
  ambience_audio_url?: string;
  label: string;
  note: string;
  created_at: string;
  updated_at: string;
  page_url: string;
  export_url: string;
}

export function venueProjects(): Promise<{ projects: VenueProject[] }> {
  return request<{ projects: VenueProject[] }>('/api/venue/projects');
}

export function createVenueProject(input: {
  title: string;
  place?: string;
  intro?: string;
  accessNote?: string;
  style?: string;
}): Promise<VenueProject> {
  return request<VenueProject>('/api/venue/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      place: input.place ?? '',
      intro: input.intro ?? '',
      access_note: input.accessNote ?? '',
      style: input.style ?? 'cinematic',
    }),
  });
}

export function updateVenueProject(
  projectId: string,
  input: { title?: string; place?: string; intro?: string; accessNote?: string; style?: string },
): Promise<VenueProject> {
  return request<VenueProject>(`/api/venue/projects/${encodeURIComponent(projectId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      place: input.place,
      intro: input.intro,
      access_note: input.accessNote,
      style: input.style,
    }),
  });
}

export function scanVenueProject(
  projectId: string,
  file: File,
  replace = false,
): Promise<VenueProject> {
  const form = new FormData();
  form.append('file', file, file.name);
  form.append('replace', replace ? 'true' : 'false');
  return request<VenueProject>(`/api/venue/projects/${encodeURIComponent(projectId)}/scan`, {
    method: 'POST',
    body: form,
  });
}

export function attachVenueAmbience(
  projectId: string,
  soundId: string,
  spotId?: string,
): Promise<VenueProject> {
  return request<VenueProject>(
    `/api/venue/projects/${encodeURIComponent(projectId)}/ambience`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sound_id: soundId, spot_id: spotId ?? '' }),
    },
  );
}

export function clearVenueAmbience(
  projectId: string,
  spotId?: string,
): Promise<VenueProject> {
  const query = spotId ? `?spot_id=${encodeURIComponent(spotId)}` : '';
  return request<VenueProject>(
    `/api/venue/projects/${encodeURIComponent(projectId)}/ambience${query}`,
    { method: 'DELETE' },
  );
}

export function deleteVenueProject(projectId: string): Promise<void> {
  return request<void>(`/api/venue/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
}

export function addVenueSpot(
  projectId: string,
  input: { title: string; caption?: string; prompt?: string },
): Promise<VenueSpot> {
  return request<VenueSpot>(`/api/venue/projects/${encodeURIComponent(projectId)}/spots`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      caption: input.caption ?? '',
      prompt: input.prompt ?? '',
    }),
  });
}

export function updateVenueSpot(
  projectId: string,
  spotId: string,
  input: { title?: string; caption?: string; prompt?: string },
): Promise<VenueSpot> {
  return request<VenueSpot>(
    `/api/venue/projects/${encodeURIComponent(projectId)}/spots/${encodeURIComponent(spotId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: input.title,
        caption: input.caption,
        prompt: input.prompt,
      }),
    },
  );
}

export function deleteVenueSpot(projectId: string, spotId: string): Promise<void> {
  return request<void>(
    `/api/venue/projects/${encodeURIComponent(projectId)}/spots/${encodeURIComponent(spotId)}`,
    { method: 'DELETE' },
  );
}

export function renderVenueSpotNarration(
  projectId: string,
  spotId: string,
  voiceId = 'default',
): Promise<VenueSpot> {
  return request<VenueSpot>(
    `/api/venue/projects/${encodeURIComponent(projectId)}/spots/${encodeURIComponent(spotId)}/narration`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en', voice_id: voiceId || 'default' }),
    },
  );
}

export function generateVenueSpotImage(projectId: string, spotId: string): Promise<VenueSpot> {
  return request<VenueSpot>(
    `/api/venue/projects/${encodeURIComponent(projectId)}/spots/${encodeURIComponent(spotId)}/image`,
    { method: 'POST' },
  );
}
