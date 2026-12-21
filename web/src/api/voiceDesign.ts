import { jsonBody, request } from './http';

export interface VoiceDesignPreset {
  id: string;
  name: string;
  description: string;
  voice_id: string;
  default_direction: string;
}

export interface VoiceDirection {
  id: string;
  title: string;
  description: string;
}

export interface VoiceDesignInfo {
  presets: VoiceDesignPreset[];
  directions: VoiceDirection[];
  label: string;
  local_only: boolean;
  worker_required: boolean;
  available: boolean;
  model_weights_required: boolean;
  direction_applied: boolean;
  direction_note: string;
  note: string;
}

export interface SavedVoiceDesign {
  id: string;
  name: string;
  preset: string;
  preset_title?: string;
  voice_id?: string;
  direction: string;
  direction_title?: string;
  description: string;
  label?: string;
  note?: string;
  created_at: string;
}

export interface VoiceDesignRenderRecord {
  id: string;
  text: string;
  preset: string;
  preset_title: string;
  voice_id: string;
  direction: string;
  direction_title: string;
  direction_applied: boolean;
  voice_design_id: string | null;
  voice_design_name: string | null;
  language: string;
  bytes: number;
  format: string;
  audio_url: string;
  download_url: string;
  label: string;
  note: string;
  created_at: string;
}

export function voiceDesignInfo(): Promise<VoiceDesignInfo> {
  return request<VoiceDesignInfo>('/api/voice-design/info');
}

export function voiceDesignVoices(): Promise<{ voices: SavedVoiceDesign[]; label?: string; note?: string }> {
  return request<{ voices: SavedVoiceDesign[]; label?: string; note?: string }>(
    '/api/voice-design/voices',
  );
}

export function createVoiceDesign(input: {
  name: string;
  preset: string;
  direction: string;
  description?: string;
}): Promise<SavedVoiceDesign> {
  return request<SavedVoiceDesign>('/api/voice-design/voices', {
    method: 'POST',
    ...jsonBody(input),
  });
}

export function renderVoiceDesign(input: {
  text: string;
  preset?: string;
  voice_design_id?: string;
  direction?: string;
  language?: string;
}): Promise<VoiceDesignRenderRecord> {
  return request<VoiceDesignRenderRecord>('/api/voice-design/render', {
    method: 'POST',
    ...jsonBody(input),
  });
}
