import { request } from './http';

export interface ScribeTurn {
  order: number;
  speaker: string;
  text: string;
  start_s?: number | null;
  end_s?: number | null;
}

export interface ScribeChapter {
  order: number;
  title: string;
  start_turn: number;
  end_turn: number;
  summary: string;
}

export interface ScribeResult {
  turns: ScribeTurn[];
  speakers: string[];
  chapters: ScribeChapter[];
  speaker_count: number;
  label: string;
  note: string;
  created_at: string;
}

export function analyzeScribeText(text: string): Promise<ScribeResult> {
  return request<ScribeResult>('/api/scribe/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
}

export function diarizeScribeAudio(audio: File): Promise<ScribeResult> {
  const form = new FormData();
  form.append('audio', audio, audio.name);
  return request<ScribeResult>('/api/scribe/audio', { method: 'POST', body: form });
}
