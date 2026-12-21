import { jsonBody, request } from './http';

export interface DuplexInfo {
  label: string;
  local_only: boolean;
  worker_required: boolean;
  available: boolean;
  fallback_available: boolean;
  full_duplex_available: boolean;
  needs_local_omni_worker: boolean;
  mode: string;
  worker?: Record<string, unknown>;
  optional_engine?: string;
  note: string;
  latency_note: string;
  endpoints?: string[];
}

export interface DuplexTurn {
  id: string;
  created_at?: string;
  input_source?: string;
  transcript: string;
  reply: string;
  audio_url?: string | null;
  tts_available?: boolean;
  note?: string;
}

export interface DuplexSession {
  id: string;
  created_at?: string;
  updated_at?: string;
  persona_name?: string;
  language?: string;
  voice_id?: string;
  mode?: string;
  full_duplex_available?: boolean;
  turns?: DuplexTurn[];
  turn_count?: number;
  label?: string;
  local_only?: boolean;
  note?: string;
  latency_note?: string;
}

export interface DuplexTurnResult {
  session_id: string;
  turn_id: string;
  mode: string;
  full_duplex_available: boolean;
  local_only: boolean;
  label?: string;
  input_source?: string;
  text: string;
  transcript: string;
  reply: string;
  audio_url?: string | null;
  audio_available: boolean;
  latency_note: string;
  latency_ms?: number;
  note: string;
  turn_count: number;
  created_at?: string;
}

export function duplexInfo(): Promise<DuplexInfo> {
  return request<DuplexInfo>('/api/duplex/info');
}

export function createDuplexSession(input: {
  persona_name?: string;
  language?: string;
  voice_id?: string;
} = {}): Promise<DuplexSession> {
  return request<DuplexSession>('/api/duplex/sessions', {
    method: 'POST',
    ...jsonBody(input),
  });
}

export function sendDuplexTurn(
  sessionId: string,
  input: { text?: string; audio?: File | null },
): Promise<DuplexTurnResult> {
  const form = new FormData();
  if (input.text) form.append('text', input.text);
  if (input.audio) form.append('audio', input.audio, input.audio.name);
  return request<DuplexTurnResult>(`/api/duplex/sessions/${encodeURIComponent(sessionId)}/turn`, {
    method: 'POST',
    body: form,
  });
}
