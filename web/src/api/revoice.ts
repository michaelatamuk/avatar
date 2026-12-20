import { request } from './http';

export interface RevoiceClip {
  id: string;
  voice_id: string;
  audio_url: string;
  bytes: number;
  label: string;
  note: string;
  created_at: string;
}

export interface RevoiceInput {
  audio: File;
  voiceId?: string;
  consentConfirmed: boolean;
}

export function revoiceSpeech(input: RevoiceInput): Promise<RevoiceClip> {
  const form = new FormData();
  form.append('audio', input.audio, input.audio.name);
  form.append('voice_id', input.voiceId?.trim() || 'default');
  form.append('consent_confirmed', input.consentConfirmed ? 'true' : 'false');
  return request<RevoiceClip>('/api/revoice/clips', { method: 'POST', body: form });
}
