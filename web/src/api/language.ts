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

export interface LanguagePhrase {
  id: string;
  order: number;
  source: string;
  target: string;
  note: string;
  pronunciation?: LanguagePronunciationResult | null;
  narration_ready?: boolean;
  narration_url?: string;
  narration_bytes?: number;
  narration_duration_seconds?: number;
  narration_note?: string;
  narration_label?: string;
}

export interface LanguageDeck {
  id: string;
  title: string;
  language: string;
  language_title: string;
  level: string;
  phrases: LanguagePhrase[];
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

export function deleteLanguagePhrase(deckId: string, phraseId: string): Promise<void> {
  return request<void>(
    `/api/language/decks/${encodeURIComponent(deckId)}/phrases/${encodeURIComponent(phraseId)}`,
    { method: 'DELETE' },
  );
}
