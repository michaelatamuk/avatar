import { request, requestBlob } from './http';

export interface MixMasterPreset {
  id: string;
  title: string;
  description: string;
  target: string;
}

export interface MixMasterInfo {
  presets: MixMasterPreset[];
  ffmpeg_available: boolean;
  label: string;
  local_only: boolean;
  worker_required: boolean;
  note: string;
}

export interface MixMasterMeasure {
  mean_volume_db: number | null;
  max_volume_db: number | null;
}

export interface MixMasterMeasured {
  input?: MixMasterMeasure;
  output?: MixMasterMeasure;
  preset_target?: string;
}

export interface MixMasterRecord {
  id: string;
  preset: string;
  preset_title: string;
  preset_target?: string;
  filename: string;
  input_bytes?: number;
  bytes: number;
  format?: string;
  audio_url: string;
  download_url: string;
  label: string;
  note: string;
  measured?: MixMasterMeasured;
  created_at: string;
}

export function mixMasterPresets(): Promise<MixMasterInfo> {
  return request<MixMasterInfo>('/api/mix-master/presets');
}

export function mixMasterClips(): Promise<{ clips: MixMasterRecord[] }> {
  return request<{ clips: MixMasterRecord[] }>('/api/mix-master/clips');
}

export function createMixMasterClip(input: {
  audio: File;
  preset: string;
}): Promise<MixMasterRecord> {
  const form = new FormData();
  form.append('audio', input.audio, input.audio.name);
  form.append('preset', input.preset);
  return request<MixMasterRecord>('/api/mix-master/clips', {
    method: 'POST',
    body: form,
  });
}

export async function downloadMixMasterClip(
  record: Pick<MixMasterRecord, 'download_url'>,
): Promise<Blob> {
  const response = await requestBlob(record.download_url);
  return response.blob();
}
