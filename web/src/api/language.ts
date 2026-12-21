import { request } from './http';

export interface LanguagePronunciationResult {
  deck_id: string;
  phrase_id: string;
  target: string;
  spoken_text: string;
  score: number;
  matched: boolean;
  feedback: string;
  method: string;
  label: string;
  note: string;
  created_at: string;
}

export interface LanguagePronunciationAudioResult {
  deck_id: string;
  phrase_id: string;
  target: string;
  transcript: string;
  spoken_text: string;
  score: number;
  matched: boolean;
  feedback: string;
  method: string;
  label: string;
  language?: string | null;
  duration_seconds?: number | null;
  note: string;
  created_at: string;
}

export interface LanguageRoleplayReply {
  deck_id: string;
  title?: string;
  language?: string;
  language_title?: string;
  level?: string;
  user_text?: string;
  reply: string;
  source: string;
  label: string;
  note: string;
  created_at: string;
}

export interface LanguagePhrase {
  id: string;
  order: number;
  source: string;
  target: string;
  note: string;
  pronunciation?: LanguagePronunciationResult | null;
  pronunciation_audio?: LanguagePronunciationAudioResult | null;
  narration_ready?: boolean;
  narration_url?: string;
  narration_bytes?: number;
  narration_duration_seconds?: number;
  narration_note?: string;
  narration_label?: string;
}

export interface LanguageLessonStep {
  order: number;
  kind: 'phrase' | 'quiz' | 'practice' | string;
  title: string;
  prompt?: string;
  phrase_id?: string;
  source?: string;
  target?: string;
  note?: string;
  question?: string;
  options?: string[];
  answer_index?: number;
  answer?: string;
  explanation?: string;
}

export interface LanguageLesson {
  id: string;
  deck_id: string;
  title: string;
  language: string;
  language_title: string;
  level: string;
  steps: LanguageLessonStep[];
  step_count: number;
  source: string;
  label: string;
  note: string;
  audio_ready: boolean;
  audio_url: string;
  audio_label: string;
  audio_note: string;
  created_at: string;
}

export interface LanguageSong {
  id: string;
  title: string;
  style: string;
  style_title: string;
  voice: string;
  lyrics: string;
  audio_url: string;
  generator: string;
  label: string;
  note: string;
  created_at: string;
}

export interface LanguageDeck {
  id: string;
  title: string;
  language: string;
  language_title: string;
  level: string;
  phrases: LanguagePhrase[];
  lessons?: LanguageLesson[];
  songs?: LanguageSong[];
  label: string;
  note: string;
  created_at: string;
  updated_at: string;
  page_url: string;
  export_url: string;
}

export function languageDecks(): Promise<{ decks: LanguageDeck[] }> {
  return request<{ decks: LanguageDeck[] }>('/api/language/decks');
}

export function createLanguageDeck(input: {
  title: string;
  language: string;
  level: string;
}): Promise<LanguageDeck> {
  return request<LanguageDeck>('/api/language/decks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function updateLanguageDeck(
  deckId: string,
  input: { title?: string; language?: string; level?: string },
): Promise<LanguageDeck> {
  return request<LanguageDeck>(`/api/language/decks/${encodeURIComponent(deckId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function deleteLanguageDeck(deckId: string): Promise<void> {
  return request<void>(`/api/language/decks/${encodeURIComponent(deckId)}`, {
    method: 'DELETE',
  });
}

export function addLanguagePhrase(
  deckId: string,
  input: { source: string; target: string; note?: string },
): Promise<LanguagePhrase> {
  return request<LanguagePhrase>(`/api/language/decks/${encodeURIComponent(deckId)}/phrases`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      source: input.source,
      target: input.target,
      note: input.note ?? '',
    }),
  });
}

export function importLanguagePhrasesCsv(
  deckId: string,
  csvText: string,
): Promise<LanguageDeck> {
  return request<LanguageDeck>(
    `/api/language/decks/${encodeURIComponent(deckId)}/phrases/import-csv`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csv_text: csvText }),
    },
  );
}

export function updateLanguagePhrase(
  deckId: string,
  phraseId: string,
  input: { source?: string; target?: string; note?: string },
): Promise<LanguagePhrase> {
  return request<LanguagePhrase>(
    `/api/language/decks/${encodeURIComponent(deckId)}/phrases/${encodeURIComponent(phraseId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
}

export function renderLanguagePhraseAudio(
  deckId: string,
  phraseId: string,
  voiceId = 'default',
): Promise<LanguagePhrase> {
  return request<LanguagePhrase>(
    `/api/language/decks/${encodeURIComponent(deckId)}/phrases/${encodeURIComponent(phraseId)}/narration`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ voice_id: voiceId || 'default' }),
    },
  );
}

export function checkLanguagePronunciation(
  deckId: string,
  phraseId: string,
  spokenText: string,
): Promise<LanguagePronunciationResult> {
  return request<LanguagePronunciationResult>(
    `/api/language/decks/${encodeURIComponent(deckId)}/phrases/${encodeURIComponent(phraseId)}/pronunciation`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spoken_text: spokenText }),
    },
  );
}

export function checkLanguagePronunciationAudio(
  deckId: string,
  phraseId: string,
  audio: File,
): Promise<LanguagePronunciationAudioResult> {
  const form = new FormData();
  form.append('audio', audio, audio.name);
  return request<LanguagePronunciationAudioResult>(
    `/api/language/decks/${encodeURIComponent(deckId)}/phrases/${encodeURIComponent(phraseId)}/pronunciation-audio`,
    { method: 'POST', body: form },
  );
}

export function startLanguageRoleplay(deckId: string): Promise<LanguageRoleplayReply> {
  return request<LanguageRoleplayReply>(
    `/api/language/decks/${encodeURIComponent(deckId)}/roleplay`,
    { method: 'POST' },
  );
}

export function sendLanguageRoleplayTurn(
  deckId: string,
  userText: string,
): Promise<LanguageRoleplayReply> {
  return request<LanguageRoleplayReply>(
    `/api/language/decks/${encodeURIComponent(deckId)}/roleplay/turn`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_text: userText }),
    },
  );
}

export function buildLanguageSong(
  deckId: string,
  input?: { style?: string; voice?: string },
): Promise<LanguageSong> {
  const params = new URLSearchParams();
  if (input?.style) params.set('style', input.style);
  if (input?.voice) params.set('voice', input.voice);
  const query = params.toString();
  return request<LanguageSong>(
    `/api/language/decks/${encodeURIComponent(deckId)}/songs${query ? `?${query}` : ''}`,
    { method: 'POST' },
  );
}

export function buildLanguageLesson(deckId: string): Promise<LanguageLesson> {
  return request<LanguageLesson>(
    `/api/language/decks/${encodeURIComponent(deckId)}/lessons`,
    { method: 'POST' },
  );
}

export function deleteLanguagePhrase(deckId: string, phraseId: string): Promise<void> {
  return request<void>(
    `/api/language/decks/${encodeURIComponent(deckId)}/phrases/${encodeURIComponent(phraseId)}`,
    { method: 'DELETE' },
  );
}
