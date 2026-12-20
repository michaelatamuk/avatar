import { request } from './http';

export interface ExhibitObject {
  id: string;
  order: number;
  title: string;
  caption: string;
  facts: string;
  source: string;
  approved: boolean;
  image_url: string;
  width: number;
  height: number;
  narration_ready: boolean;
  narration_url: string;
  narration_bytes: number;
  narration_rendered_at: string;
  narration_language: string;
  narration_voice_id: string;
  narration_note: string;
  label: string;
  note: string;
  sculpt_ready?: boolean;
  sculpt_model_id?: string;
  sculpt_preview_url?: string;
  sculpt_glb_url?: string;
  sculpt_generator?: string;
  sculpt_label?: string;
  sculpt_note?: string;
}

export interface ExhibitProject {
  id: string;
  title: string;
  intro: string;
  guide_name: string;
  objects: ExhibitObject[];
  label: string;
  note: string;
  created_at: string;
  updated_at: string;
  page_url: string;
  export_url: string;
}

export function exhibitProjects(): Promise<{ projects: ExhibitProject[] }> {
  return request<{ projects: ExhibitProject[] }>('/api/exhibit/projects');
}

export function createExhibitProject(input: {
  title: string;
  intro?: string;
  guideName?: string;
}): Promise<ExhibitProject> {
  return request<ExhibitProject>('/api/exhibit/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      intro: input.intro ?? '',
      guide_name: input.guideName ?? 'Exhibit guide',
    }),
  });
}

export function updateExhibitProject(
  projectId: string,
  input: { title?: string; intro?: string; guideName?: string },
): Promise<ExhibitProject> {
  return request<ExhibitProject>(`/api/exhibit/projects/${encodeURIComponent(projectId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      intro: input.intro,
      guide_name: input.guideName,
    }),
  });
}

export function deleteExhibitProject(projectId: string): Promise<void> {
  return request<void>(`/api/exhibit/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });
}

export function addExhibitObject(
  projectId: string,
  input: {
    image: File;
    title: string;
    caption?: string;
    facts?: string;
    source?: string;
  },
): Promise<ExhibitObject> {
  const form = new FormData();
  form.append('image', input.image, input.image.name);
  form.append('title', input.title);
  form.append('caption', input.caption ?? '');
  form.append('facts', input.facts ?? '');
  form.append('source', input.source ?? '');
  return request<ExhibitObject>(
    `/api/exhibit/projects/${encodeURIComponent(projectId)}/objects`,
    { method: 'POST', body: form },
  );
}

export function updateExhibitObject(
  projectId: string,
  objectId: string,
  input: {
    title?: string;
    caption?: string;
    facts?: string;
    source?: string;
    approved?: boolean;
  },
): Promise<ExhibitObject> {
  return request<ExhibitObject>(
    `/api/exhibit/projects/${encodeURIComponent(projectId)}/objects/${encodeURIComponent(objectId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
}

export function deleteExhibitObject(projectId: string, objectId: string): Promise<void> {
  return request<void>(
    `/api/exhibit/projects/${encodeURIComponent(projectId)}/objects/${encodeURIComponent(objectId)}`,
    { method: 'DELETE' },
  );
}

export function renderExhibitNarration(
  projectId: string,
  objectId: string,
): Promise<ExhibitObject> {
  return request<ExhibitObject>(
    `/api/exhibit/projects/${encodeURIComponent(projectId)}/objects/${encodeURIComponent(objectId)}/narration`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en', voice_id: 'default' }),
    },
  );
}

export function renderExhibitObjectSculpt(
  projectId: string,
  objectId: string,
  mode: 'turntable' | 'model' = 'turntable',
): Promise<ExhibitObject> {
  const query = mode === 'model' ? '?mode=model' : '';
  return request<ExhibitObject>(
    `/api/exhibit/projects/${encodeURIComponent(projectId)}/objects/${encodeURIComponent(objectId)}/sculpt${query}`,
    {
      method: 'POST',
    },
  );
}
