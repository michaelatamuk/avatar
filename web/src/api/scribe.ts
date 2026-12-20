import { request } from './http';

export interface ScribeTurn {
  order: number;
  speaker: string;
  text: string;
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
