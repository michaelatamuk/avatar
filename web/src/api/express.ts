import { request } from './http';

export interface ExpressInfo {
  label: string;
  local_only: boolean;
  worker_required: boolean;
  available: boolean;
  needs_local_express_worker: boolean;
  worker?: Record<string, unknown>;
  optional_engine?: string;
  media_types?: string[];
  note: string;
  endpoints?: string[];
}

export interface ExpressResult {
  id?: string;
  video_url?: string;
  download_url?: string;
  source_kind?: string;
  audio_muxed?: boolean;
  label?: string;
  note?: string;
}

export function expressInfo(): Promise<ExpressInfo> {
  return request<ExpressInfo>('/api/express/info');
}

export function createExpressClip(input: {
  media: File;
  prompt?: string;
  audio?: File | null;
}): Promise<ExpressResult> {
  const form = new FormData();
  form.append('media', input.media, input.media.name);
  if (input.prompt) form.append('prompt', input.prompt);
  if (input.audio) form.append('audio', input.audio, input.audio.name);
  return request<ExpressResult>('/api/express/clips', { method: 'POST', body: form });
}
