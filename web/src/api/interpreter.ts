import { jsonBody, request } from './http';

export interface InterpreterLanguage {
  code: string;
  title: string;
}

export interface InterpreterInfo {
  label: string;
  local_only: boolean;
  worker_required: boolean;
  available: boolean;
  fallback_available: boolean;
  streaming_worker_available: boolean;
  streaming_available?: boolean;
  needs_local_streaming_worker: boolean;
  mode: string;
  worker?: Record<string, unknown>;
  optional_engine?: string;
  languages?: InterpreterLanguage[];
  note: string;
  streaming_note?: string;
  fallback_note?: string;
  endpoints?: string[];
}

export interface InterpreterTurn {
  id: string;
  created_at?: string;
  text: string;
  translation: string;
  provider?: string;
  provider_label?: string;
  fallback?: boolean;
  fallback_kind?: string;
  label?: string;
  note?: string;
}

export interface InterpreterSession {
  id: string;
  created_at?: string;
  updated_at?: string;
  title?: string;
  source_language: string;
  source_language_title?: string;
  target_language: string;
  target_language_title?: string;
  mode?: string;
  streaming_worker_available?: boolean;
  turns?: InterpreterTurn[];
  turn_count?: number;
  label?: string;
  local_only?: boolean;
  note?: string;
  streaming_note?: string;
  fallback_note?: string;
}

export interface InterpreterTranslateResult {
  session_id: string;
  turn_id: string;
  mode: string;
  streaming_worker_available: boolean;
  local_only: boolean;
  label?: string;
  source_language?: string;
  target_language?: string;
  text: string;
  translation: string;
  translated_text?: string;
  provider: string;
  provider_label: string;
  fallback: boolean;
  fallback_kind?: string;
  streaming_note?: string;
  note: string;
  turn_count: number;
  created_at?: string;
}

export function interpreterInfo(): Promise<InterpreterInfo> {
  return request<InterpreterInfo>('/api/interpreter/info');
}

export function listInterpreterSessions(): Promise<{
  sessions: InterpreterSession[];
  label?: string;
  local_only?: boolean;
  note?: string;
}> {
  return request('/api/interpreter/sessions');
}

export function createInterpreterSession(input: {
  source_language: string;
  target_language: string;
  title?: string;
}): Promise<InterpreterSession> {
  return request<InterpreterSession>('/api/interpreter/sessions', {
    method: 'POST',
    ...jsonBody(input),
  });
}

export function getInterpreterSession(sessionId: string): Promise<InterpreterSession> {
  return request<InterpreterSession>(
    `/api/interpreter/sessions/${encodeURIComponent(sessionId)}`,
  );
}

export function translateInterpreterText(
  sessionId: string,
  text: string,
): Promise<InterpreterTranslateResult> {
  return request<InterpreterTranslateResult>(
    `/api/interpreter/sessions/${encodeURIComponent(sessionId)}/translate`,
    {
      method: 'POST',
      ...jsonBody({ text }),
    },
  );
}
