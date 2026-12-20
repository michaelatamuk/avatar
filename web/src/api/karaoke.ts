import { request } from './http';

export interface KaraokeLine {
  id: string;
  start_seconds: number;
  text: string;
}

export interface KaraokeProject {
  id: string;
  title: string;
  source_type: string;
  song_id: string;
  audio_url: string;
  instrumental_ready: boolean;
  instrumental_note: string;
  instrumental_url: string;
  lyrics_raw: string;
  synced: boolean;
  lines: KaraokeLine[];
  consent_confirmed: boolean;
  label: string;
  note: string;
  conversion_note: string;
  created_at: string;
  updated_at: string;
  lrc_url: string;
  srt_url: string;
  cover_ready?: boolean;
  cover_url?: string;
  cover_bytes?: number;
  cover_rendered_at?: string;
  cover_generator?: string;
  cover_model?: string;
  cover_label?: string;
  cover_note?: string;
  cover_voice_id?: string;
  clip_ready?: boolean;
  clip_url?: string;
  clip_bytes?: number;
  clip_label?: string;
  clip_persona_id?: string;
  clip_persona_name?: string;
  clip_note?: string;
  clip_rendered_at?: string;
}

export interface KaraokeInfo {
  audio_types: string[];
  label: string;
  local_only: boolean;
  conversion_available: boolean;
  worker?: {
    worker_configured?: boolean;
    worker_local?: boolean;
    worker_voice_convert_available?: boolean;
    worker_model?: string;
  };
  note: string;
}

export function karaokeInfo(): Promise<KaraokeInfo> {
  return request<KaraokeInfo>('/api/karaoke/info');
}

export function generateKaraokeCover(
  projectId: string,
  voiceId = 'default',
): Promise<KaraokeProject> {
  const form = new FormData();
  form.append('voice_id', voiceId);
  return request<KaraokeProject>(
    `/api/karaoke/projects/${encodeURIComponent(projectId)}/cover`,
    { method: 'POST', body: form },
  );
}

export function generateKaraokeLipsync(
  projectId: string,
  personaId: string,
): Promise<KaraokeProject> {
  const form = new FormData();
  form.append('persona_id', personaId);
  return request<KaraokeProject>(
    `/api/karaoke/projects/${encodeURIComponent(projectId)}/lipsync`,
    { method: 'POST', body: form },
  );
}

export function karaokeProjects(): Promise<{ projects: KaraokeProject[] }> {
  return request<{ projects: KaraokeProject[] }>('/api/karaoke/projects');
}

export function createKaraokeProject(input: {
  title: string;
  lyrics?: string;
  consentConfirmed?: boolean;
  songId?: string;
  audio?: File | null;
}): Promise<KaraokeProject> {
  const form = new FormData();
  form.append('title', input.title);
  form.append('lyrics', input.lyrics ?? '');
  form.append('consent_confirmed', input.consentConfirmed ? 'true' : 'false');
  form.append('song_id', input.songId ?? '');
  if (input.audio) form.append('audio', input.audio, input.audio.name);
  return request<KaraokeProject>('/api/karaoke/projects', { method: 'POST', body: form });
}

export function updateKaraokeProject(
  projectId: string,
  input: { title?: string; lyrics?: string; consentConfirmed?: boolean },
): Promise<KaraokeProject> {
  return request<KaraokeProject>(`/api/karaoke/projects/${encodeURIComponent(projectId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      lyrics: input.lyrics,
      consent_confirmed: input.consentConfirmed,
    }),
  });
}

export function deleteKaraokeProject(projectId: string): Promise<void> {
  return request<void>(`/api/karaoke/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
}
