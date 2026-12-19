import type {
  PresenterBrand,
  PresenterScript,
  PresenterStyle,
  ProvenanceManifest,
  RenderJob,
} from '../types';
import { ensureOk, jsonBody, request } from './http';

export const presenterApi = {
  draftPresenter: (personaId: string, brief: string, style = 'neutral') =>
    request<{ script: string }>('/api/presenter/draft', {
      method: 'POST',
      ...jsonBody({ persona_id: personaId, brief, style }),
    }),
  presenterStyles: () => request<{ styles: PresenterStyle[] }>('/api/presenter/styles'),
  presenterBrand: () => request<PresenterBrand>('/api/presenter/brand'),
  updatePresenterBrand: (input: {
    enabled: boolean;
    brand_name: string;
    tagline: string;
    accent_color: string;
  }) =>
    request<PresenterBrand>('/api/presenter/brand', { method: 'PUT', ...jsonBody(input) }),
  presenterScripts: (personaId: string) =>
    request<PresenterScript[]>(
      `/api/presenter/scripts?persona_id=${encodeURIComponent(personaId)}`,
    ),
  savePresenterScript: (input: {
    persona_id: string;
    title?: string;
    script: string;
    style?: string;
    language?: string;
    voice_id?: string;
  }) => request<PresenterScript>('/api/presenter/scripts', { method: 'POST', ...jsonBody(input) }),
  deletePresenterScript: (scriptId: string) =>
    request<void>(`/api/presenter/scripts/${scriptId}`, { method: 'DELETE' }),
  retryPresenterJob: (jobId: string) =>
    request<RenderJob>(`/api/presenter/jobs/${jobId}/retry`, { method: 'POST' }),
  presenterFromSource: (
    personaId: string,
    source: { url?: string; text?: string },
    style = 'neutral',
  ) =>
    request<{
      script: string;
      source_chars: number;
      title: string;
      language?: string;
      duration_seconds?: number | null;
    }>('/api/presenter/from-source', {
      method: 'POST',
      ...jsonBody({ persona_id: personaId, style, ...source }),
    }),
  presenterFromFile: (personaId: string, file: File, style = 'neutral') => {
    const form = new FormData();
    form.append('persona_id', personaId);
    form.append('style', style);
    form.append('file', file, file.name);
    return request<{
      script: string;
      source_chars: number;
      title: string;
      language?: string;
      duration_seconds?: number | null;
    }>('/api/presenter/from-file', { method: 'POST', body: form });
  },
  presenterFromAudio: (
    personaId: string,
    file: File,
    style = 'neutral',
    mode: 'transcript' | 'script' = 'transcript',
  ) => {
    const form = new FormData();
    form.append('persona_id', personaId);
    form.append('style', style);
    form.append('mode', mode);
    form.append('file', file, file.name);
    return request<{
      script: string;
      source_chars: number;
      title: string;
      language?: string;
      duration_seconds?: number | null;
    }>('/api/presenter/from-audio', { method: 'POST', body: form });
  },
  translatePresenter: (personaId: string, text: string, targetLanguage: string, glossary = '') =>
    request<{ text: string; target_language: string }>('/api/presenter/translate', {
      method: 'POST',
      ...jsonBody({
        persona_id: personaId,
        text,
        target_language: targetLanguage,
        glossary,
      }),
    }),
  presenterSubtitles: async (script: string, format: 'srt' | 'vtt'): Promise<string> => {
    const response = await fetch('/api/presenter/subtitles', {
      method: 'POST',
      ...jsonBody({ script, format }),
    });
    await ensureOk(response);
    return response.text();
  },
  presenterSegments: (script: string) =>
    request<{
      segments: { index: number; text: string; characters: number; est_seconds: number }[];
      total_seconds: number;
      words_per_minute: number;
    }>('/api/presenter/segments', { method: 'POST', ...jsonBody({ script }) }),
  translatePresenterSegments: (
    personaId: string,
    segments: string[],
    targetLanguage: string,
    glossary = '',
  ) =>
    request<{ segments: string[]; target_language: string }>(
      '/api/presenter/segments/translate',
      {
        method: 'POST',
        ...jsonBody({
          persona_id: personaId,
          segments,
          target_language: targetLanguage,
          glossary,
        }),
      },
    ),
  previewPresenter: async (input: {
    persona_id: string;
    script: string;
    style?: string;
    language?: string;
    voice_id?: string;
    aspect?: string;
    captions?: string;
    full?: boolean;
  }): Promise<{ blob: Blob; previewText: string }> => {
    const response = await fetch('/api/presenter/preview', {
      method: 'POST',
      ...jsonBody(input),
    });
    await ensureOk(response);
    const encoded = response.headers.get('x-avatar-preview-text') ?? '';
    let previewText = '';
    try {
      previewText = encoded ? decodeURIComponent(encoded) : '';
    } catch {
      previewText = '';
    }
    return { blob: await response.blob(), previewText };
  },
  presenterProjects: (personaId?: string) =>
    request<import('../types').PresenterProject[]>(
      personaId
        ? `/api/presenter/projects?persona_id=${encodeURIComponent(personaId)}`
        : '/api/presenter/projects',
    ),
  createPresenterProject: (input: {
    persona_id: string;
    name: string;
    settings?: Record<string, unknown>;
    job_ids?: string[];
  }) =>
    request<import('../types').PresenterProject>('/api/presenter/projects', {
      method: 'POST',
      ...jsonBody(input),
    }),
  updatePresenterProject: (
    projectId: string,
    patch: { name?: string; settings?: Record<string, unknown> },
  ) =>
    request<import('../types').PresenterProject>(
      `/api/presenter/projects/${encodeURIComponent(projectId)}`,
      { method: 'PATCH', ...jsonBody(patch) },
    ),
  addPresenterProjectClip: (projectId: string, jobId: string) =>
    request<import('../types').PresenterProject>(
      `/api/presenter/projects/${encodeURIComponent(projectId)}/clips`,
      { method: 'POST', ...jsonBody({ job_id: jobId }) },
    ),
  removePresenterProjectClip: (projectId: string, jobId: string) =>
    request<import('../types').PresenterProject>(
      `/api/presenter/projects/${encodeURIComponent(projectId)}/clips/${encodeURIComponent(jobId)}`,
      { method: 'DELETE' },
    ),
  deletePresenterProject: (projectId: string) =>
    request<void>(`/api/presenter/projects/${encodeURIComponent(projectId)}`, { method: 'DELETE' }),
  presenterShows: (personaId?: string) =>
    request<import('../types').PresenterShow[]>(
      personaId
        ? `/api/presenter/shows?persona_id=${encodeURIComponent(personaId)}`
        : '/api/presenter/shows',
    ),
  createPresenterShow: (input: {
    persona_id: string;
    name: string;
    template_id?: string;
    voice_id?: string;
    aspect?: string;
    captions?: string;
    language?: string;
    style?: string;
    brand_enabled?: boolean;
    cadence_days?: number | null;
  }) =>
    request<import('../types').PresenterShow>('/api/presenter/shows', {
      method: 'POST',
      ...jsonBody(input),
    }),
  updatePresenterShow: (showId: string, patch: Record<string, unknown>) =>
    request<import('../types').PresenterShow>(`/api/presenter/shows/${encodeURIComponent(showId)}`, {
      method: 'PATCH',
      ...jsonBody(patch),
    }),
  deletePresenterShow: (showId: string) =>
    request<void>(`/api/presenter/shows/${encodeURIComponent(showId)}`, { method: 'DELETE' }),
  createPresenterVariants: (input: {
    persona_id: string;
    title: string;
    script: string;
    language?: string;
    voice_id?: string;
    style?: string;
    captions?: string;
    aspects: string[];
  }) =>
    request<RenderJob[]>('/api/presenter/jobs/variants', {
      method: 'POST',
      ...jsonBody(input),
    }),
  presenterJobs: (personaId?: string) =>
    request<RenderJob[]>(
      personaId
        ? `/api/presenter/jobs?persona_id=${encodeURIComponent(personaId)}`
        : '/api/presenter/jobs',
    ),
  presenterJob: (jobId: string) =>
    request<RenderJob>(`/api/presenter/jobs/${encodeURIComponent(jobId)}`),
  createPresenterJob: (input: {
    persona_id: string;
    title: string;
    script: string;
    language?: string;
    voice_id?: string;
    style?: string;
    aspect?: string;
    captions?: string;
  }) => request<RenderJob>('/api/presenter/jobs', { method: 'POST', ...jsonBody(input) }),
  createPresenterBatch: (
    personaId: string,
    items: {
      title: string;
      script: string;
      language?: string;
      voice_id?: string;
      aspect?: string;
      captions?: string;
    }[],
  ) =>
    request<RenderJob[]>('/api/presenter/jobs/batch', {
      method: 'POST',
      ...jsonBody({ persona_id: personaId, items }),
    }),
  deletePresenterJob: (jobId: string) =>
    request<void>(`/api/presenter/jobs/${jobId}`, { method: 'DELETE' }),
  presenterJobSubtitles: async (
    jobId: string,
    format: 'srt' | 'vtt',
  ): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch(`/api/presenter/jobs/${jobId}/subtitles?format=${format}`);
    await ensureOk(response);
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    return {
      blob: await response.blob(),
      filename: match?.[1] ?? `clip-subtitles.${format}`,
    };
  },
  exportPresenterPack: async (
    jobIds: string[],
    includeVideo = true,
  ): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch('/api/presenter/export', {
      method: 'POST',
      ...jsonBody({ job_ids: jobIds, include_video: includeVideo }),
    });
    await ensureOk(response);
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    return {
      blob: await response.blob(),
      filename: match?.[1] ?? 'presenter-export.zip',
    };
  },
  presenterJobProvenance: (jobId: string) =>
    request<ProvenanceManifest>(`/api/presenter/jobs/${jobId}/provenance`),
  jobProvenance: (jobId: string) =>
    request<ProvenanceManifest>(`/api/presenter/jobs/${jobId}/provenance`),
};
