import { jsonBody, request } from './http';

export interface SenseFillers {
  word: string;
  count: number;
}

export interface SenseTone {
  label: string;
  positive: number;
  negative: number;
  positive_words: string[];
  negative_words: string[];
}

export interface SenseResult {
  label: string;
  method?: string;
  note: string;
  local_only: boolean;
  worker_required: boolean;
  audio_model_used?: boolean;
  text?: string;
  word_count: number;
  unique_word_count?: number;
  sentence_count?: number;
  filler_count: number;
  filler_ratio: number;
  fillers?: SenseFillers[];
  duration_s?: number | null;
  words_per_minute?: number | null;
  pace_wpm?: number | null;
  pace_label?: string | null;
  tone: string;
  tone_label?: string;
  positive_words?: string[];
  negative_words?: string[];
  tone_detail?: SenseTone;
  engagement_score: number;
  engagement_band?: string;
}

export interface SenseGateInfo {
  available: boolean;
  worker_required: boolean;
  label: string;
  note: string;
  needs_local_audio_worker?: boolean;
  needs_local_face_worker?: boolean;
}

export interface SenseInfo {
  label: string;
  note: string;
  local_only: boolean;
  worker_required: boolean;
  transcript?: SenseGateInfo;
  capabilities?: {
    transcript?: SenseGateInfo;
    audio_emotion?: SenseGateInfo;
    face_signals?: SenseGateInfo;
  };
  endpoints?: string[];
}

export function senseInfo(): Promise<SenseInfo> {
  return request<SenseInfo>('/api/sense/info');
}

export function analyzeSense(input: {
  text?: string;
  transcript?: string;
  duration_s?: number | null;
}): Promise<SenseResult> {
  return request<SenseResult>('/api/sense/analyze', {
    method: 'POST',
    ...jsonBody(input),
  });
}

export interface SenseEmotionLabel {
  label: string;
  raw_label?: string;
  score: number;
}

export interface SenseAudioResult {
  label: string;
  method?: string;
  note?: string;
  local_only?: boolean;
  worker_required?: boolean;
  audio_model_used?: boolean;
  model?: string;
  emotion?: { top: string; top_score: number; labels: SenseEmotionLabel[] };
  prosody?: {
    duration_s?: number;
    rms_mean?: number;
    rms_peak?: number;
    silence_ratio?: number;
    energy_variation?: number;
    zero_crossing_rate?: number;
    pitch_hz?: number | null;
    voiced_ratio?: number;
  };
}

export interface SenseFaceResult {
  label: string;
  method?: string;
  note?: string;
  local_only?: boolean;
  worker_required?: boolean;
  model?: string;
  face_detected?: boolean;
  frames_analyzed?: number;
  frames_with_face?: number;
  face_presence_ratio?: number;
  eye_contact_ratio?: number;
  smile_score?: number;
  blink_score?: number;
  jaw_open_score?: number;
  brow_score?: number;
  head?: { yaw: number; pitch: number; roll: number };
  gaze_offset?: { x: number; y: number };
  media_type?: string;
}

export function analyzeSenseAudio(audio: File): Promise<SenseAudioResult> {
  const form = new FormData();
  form.append('audio', audio, audio.name);
  return request<SenseAudioResult>('/api/sense/analyze-audio', { method: 'POST', body: form });
}

export function analyzeSenseFace(media: File): Promise<SenseFaceResult> {
  const form = new FormData();
  form.append('media', media, media.name);
  return request<SenseFaceResult>('/api/sense/analyze-face', { method: 'POST', body: form });
}
