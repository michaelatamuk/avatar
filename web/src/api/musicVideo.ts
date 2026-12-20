import { request } from './http';

export interface MusicVideoOption {
  id: string;
  title: string;
}

export interface MusicVideoPresets {
  styles: MusicVideoOption[];
  motions: MusicVideoOption[];
  label: string;
  local_only: boolean;
  note: string;
}

export interface MusicVideoScene {
  id: string;
  order: number;
  section: string;
  lyrics_excerpt: string;
  prompt: string;
  style: string;
  image_id: string;
  image_url: string;
  image_generator: string;
  motion: string;
  duration: number;
  sound_ids: string[];
}

export interface MusicVideoProject {
  id: string;
  title: string;
  song_id: string;
  song_title: string;
  song_style_title: string;
  song_audio_url: string;
  persona_id: string;
  style: string;
  status: string;
  label: string;
  note: string;
  scenes: MusicVideoScene[];
  sound_ids?: string[];
  created_at: string;
  updated_at: string;
}

export function musicVideoPresets(): Promise<MusicVideoPresets> {
  return request<MusicVideoPresets>('/api/music-video/presets');
}

export function musicVideoProjects(): Promise<{ projects: MusicVideoProject[] }> {
  return request<{ projects: MusicVideoProject[] }>('/api/music-video/projects');
}

export function createMusicVideoProject(input: {
  title: string;
  songId?: string;
  personaId?: string;
  lyrics?: string;
  style?: string;
}): Promise<MusicVideoProject> {
  return request<MusicVideoProject>('/api/music-video/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      song_id: input.songId ?? '',
      persona_id: input.personaId ?? '',
      lyrics: input.lyrics ?? '',
      style: input.style ?? 'cinematic',
    }),
  });
}

export function updateMusicVideoProject(
  projectId: string,
  input: {
    title?: string;
    songId?: string;
    personaId?: string;
    style?: string;
    soundIds?: string[];
  },
): Promise<MusicVideoProject> {
  return request<MusicVideoProject>(`/api/music-video/projects/${encodeURIComponent(projectId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      song_id: input.songId,
      persona_id: input.personaId,
      style: input.style,
      sound_ids: input.soundIds,
    }),
  });
}

export function deleteMusicVideoProject(projectId: string): Promise<void> {
  return request<void>(`/api/music-video/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
}

export function addMusicVideoScene(
  projectId: string,
  input: { section?: string; prompt?: string; style?: string; duration?: number },
): Promise<MusicVideoScene> {
  return request<MusicVideoScene>(
    `/api/music-video/projects/${encodeURIComponent(projectId)}/scenes`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        section: input.section ?? '',
        prompt: input.prompt ?? '',
        style: input.style ?? '',
        duration: input.duration ?? 4,
      }),
    },
  );
}

export function updateMusicVideoScene(
  projectId: string,
  sceneId: string,
  input: {
    section?: string;
    lyrics_excerpt?: string;
    prompt?: string;
    style?: string;
    motion?: string;
    duration?: number;
  },
): Promise<MusicVideoScene> {
  return request<MusicVideoScene>(
    `/api/music-video/projects/${encodeURIComponent(projectId)}/scenes/${encodeURIComponent(sceneId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
}

export function deleteMusicVideoScene(projectId: string, sceneId: string): Promise<void> {
  return request<void>(
    `/api/music-video/projects/${encodeURIComponent(projectId)}/scenes/${encodeURIComponent(sceneId)}`,
    { method: 'DELETE' },
  );
}

export function generateMusicVideoSceneImage(
  projectId: string,
  sceneId: string,
): Promise<MusicVideoScene> {
  return request<MusicVideoScene>(
    `/api/music-video/projects/${encodeURIComponent(projectId)}/scenes/${encodeURIComponent(sceneId)}/image`,
    { method: 'POST' },
  );
}

export function musicVideoBundleUrl(projectId: string): string {
  return `/api/music-video/projects/${encodeURIComponent(projectId)}/bundle`;
}

export interface MusicVideoRender {
  id: string;
  project_id: string;
  project_title: string;
  format: 'mp4' | 'gif' | string;
  media_type: string;
  filename: string;
  bytes: number;
  width: number;
  height: number;
  fps: number;
  duration_seconds: number;
  audio_included: boolean;
  song_audio_url: string;
  used_placeholder: boolean;
  generator: string;
  label: string;
  note: string;
  created_at: string;
  download_url: string;
  lip_sync_included?: boolean;
}

export function renderMusicVideoProject(projectId: string): Promise<MusicVideoRender> {
  return request<MusicVideoRender>(
    `/api/music-video/projects/${encodeURIComponent(projectId)}/render`,
    { method: 'POST' },
  );
}

export function renderMusicVideoProjectUnified(
  projectId: string,
  personaId: string,
): Promise<MusicVideoRender> {
  const form = new FormData();
  form.append('persona_id', personaId);
  return request<MusicVideoRender>(
    `/api/music-video/projects/${encodeURIComponent(projectId)}/render-unified`,
    { method: 'POST', body: form },
  );
}

export function musicVideoRenders(projectId: string): Promise<{ renders: MusicVideoRender[] }> {
  return request<{ renders: MusicVideoRender[] }>(
    `/api/music-video/projects/${encodeURIComponent(projectId)}/renders`,
  );
}

export function deleteMusicVideoRender(renderId: string): Promise<void> {
  return request<void>(`/api/music-video/renders/${encodeURIComponent(renderId)}`, {
    method: 'DELETE',
  });
}
