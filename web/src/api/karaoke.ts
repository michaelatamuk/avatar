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
