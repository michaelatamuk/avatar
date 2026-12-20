import { request } from './http';

export interface StoryboardOption {
  id: string;
  title: string;
}

export interface StoryboardInfo {
  styles: StoryboardOption[];
  durations: number[];
  label: string;
  local_only: boolean;
  note: string;
}

export interface StoryboardPanel {
  id: string;
  order: number;
  prompt: string;
  dialogue: string;
  speaker: string;
  duration: number;
  image_id: string;
  image_url: string;
  image_generator: string;
  narration_ready?: boolean;
  narration_url?: string;
  narration_bytes?: number;
  narration_language?: string;
  narration_voice_id?: string;
  narration_label?: string;
  narration_note?: string;
}

export interface StoryboardProject {
  id: string;
  title: string;
  script: string;
  style: string;
  persona_id: string;
  status: string;
  label: string;
  note: string;
  panels: StoryboardPanel[];
  created_at: string;
  updated_at: string;
}

export function storyboardInfo(): Promise<StoryboardInfo> {
  return request<StoryboardInfo>('/api/storyboard/info');
}

export function storyboardProjects(): Promise<{ projects: StoryboardProject[] }> {
  return request<{ projects: StoryboardProject[] }>('/api/storyboard/projects');
}

export function createStoryboardProject(input: {
  title: string;
  script?: string;
  style?: string;
  personaId?: string;
}): Promise<StoryboardProject> {
  return request<StoryboardProject>('/api/storyboard/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      script: input.script ?? '',
      style: input.style ?? 'cinematic',
      persona_id: input.personaId ?? '',
    }),
  });
}

export function updateStoryboardProject(
  projectId: string,
  input: { title?: string; script?: string; style?: string; personaId?: string },
): Promise<StoryboardProject> {
  return request<StoryboardProject>(
    `/api/storyboard/projects/${encodeURIComponent(projectId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: input.title,
        script: input.script,
        style: input.style,
        persona_id: input.personaId,
      }),
    },
  );
}

export function deleteStoryboardProject(projectId: string): Promise<void> {
  return request<void>(`/api/storyboard/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
}

export function addStoryboardPanel(
  projectId: string,
  input: { prompt?: string; dialogue?: string; speaker?: string; duration?: number },
): Promise<StoryboardPanel> {
  return request<StoryboardPanel>(
    `/api/storyboard/projects/${encodeURIComponent(projectId)}/panels`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: input.prompt ?? '',
        dialogue: input.dialogue ?? '',
        speaker: input.speaker ?? '',
        duration: input.duration ?? 3,
      }),
    },
  );
}

export function updateStoryboardPanel(
  projectId: string,
  panelId: string,
  input: { prompt: string; dialogue: string; speaker: string; duration: number },
): Promise<StoryboardPanel> {
  return request<StoryboardPanel>(
    `/api/storyboard/projects/${encodeURIComponent(projectId)}/panels/${encodeURIComponent(panelId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
}

export function deleteStoryboardPanel(projectId: string, panelId: string): Promise<void> {
  return request<void>(
    `/api/storyboard/projects/${encodeURIComponent(projectId)}/panels/${encodeURIComponent(panelId)}`,
    { method: 'DELETE' },
  );
}

export function generateStoryboardPanelImage(
  projectId: string,
  panelId: string,
): Promise<StoryboardPanel> {
  return request<StoryboardPanel>(
    `/api/storyboard/projects/${encodeURIComponent(projectId)}/panels/${encodeURIComponent(panelId)}/image`,
    { method: 'POST' },
  );
}

export function renderStoryboardPanelNarration(
  projectId: string,
  panelId: string,
): Promise<StoryboardPanel> {
  return request<StoryboardPanel>(
    `/api/storyboard/projects/${encodeURIComponent(projectId)}/panels/${encodeURIComponent(panelId)}/narration`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en', voice_id: 'default' }),
    },
  );
}

export function storyboardExportUrl(projectId: string, format: 'html' | 'pdf' | 'json' | 'csv'): string {
  return `/api/storyboard/projects/${encodeURIComponent(projectId)}/export?format=${format}`;
}
