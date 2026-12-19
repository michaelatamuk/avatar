import { useState } from 'react';
import { api } from '../../../api';

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export interface PresenterSourceState {
  busy: null | 'draft' | 'polish' | 'source' | 'file' | 'audio' | 'segments' | 'translate' | 'translateSegments';
  error: string | null;
  clearError: () => void;
  draftScript: (personaId: string, brief: string, styleId: string) => Promise<string | null>;
  polishScript: (personaId: string, text: string, styleId: string) => Promise<string | null>;
  fromSource: (
    personaId: string,
    value: string,
    styleId: string,
  ) => Promise<{ script: string; title: string; language?: string } | null>;
  fromFile: (
    personaId: string,
    file: File,
    styleId: string,
  ) => Promise<{ script: string; title: string; language?: string } | null>;
  fromAudio: (
    personaId: string,
    file: File,
    styleId: string,
  ) => Promise<{ script: string; title: string; language?: string } | null>;
  translateScript: (
    personaId: string,
    text: string,
    targetLanguage: string,
    glossary?: string,
  ) => Promise<{ text: string; target_language: string } | null>;
  loadSegments: (
    script: string,
  ) => Promise<{ segments: { index: number; text: string; characters: number; est_seconds: number }[]; total_seconds: number; words_per_minute: number } | null>;
  translateSegments: (
    personaId: string,
    segments: string[],
    targetLanguage: string,
    glossary?: string,
  ) => Promise<{ segments: string[]; target_language: string } | null>;
}

/** Draft/polish and "from a file / link / recording" source imports for Present. */
export function usePresenterSource(): PresenterSourceState {
  const [busy, setBusy] = useState<PresenterSourceState['busy']>(null);
  const [error, setError] = useState<string | null>(null);

  async function run<T>(kind: NonNullable<PresenterSourceState['busy']>, action: () => Promise<T>): Promise<T | null> {
    if (busy) return null;
    setBusy(kind);
    setError(null);
    try {
      return await action();
    } catch (caught) {
      setError(message(caught));
      return null;
    } finally {
      setBusy(null);
    }
  }

  return {
    busy,
    error,
    clearError: () => setError(null),
    draftScript: (personaId, brief, styleId) =>
      run('draft', async () => (await api.draftPresenter(personaId, brief.trim(), styleId)).script.slice(0, 2000)),
    polishScript: (personaId, text, styleId) =>
      run('polish', async () => (await api.draftPresenter(personaId, text.trim(), styleId)).script.slice(0, 2000)),
    fromSource: (personaId, value, styleId) => {
      const source = /^https?:\/\//i.test(value.trim()) ? { url: value.trim() } : { text: value.trim() };
      return run('source', async () => {
        const result = await api.presenterFromSource(personaId, source, styleId);
        return {
          script: result.script.slice(0, 2000),
          title: result.title,
          language: result.language,
        };
      });
    },
    fromFile: (personaId, file, styleId) =>
      run('file', async () => {
        const result = await api.presenterFromFile(personaId, file, styleId);
        return {
          script: result.script.slice(0, 2000),
          title: result.title,
          language: result.language,
        };
      }),
    fromAudio: (personaId, file, styleId) =>
      run('audio', async () => {
        const result = await api.presenterFromAudio(personaId, file, styleId, 'transcript');
        return {
          script: result.script.slice(0, 2000),
          title: result.title,
          language: result.language,
        };
      }),
    translateScript: (personaId, text, targetLanguage, glossary = '') =>
      run('translate', async () =>
        api.translatePresenter(personaId, text.trim(), targetLanguage, glossary),
      ),
    loadSegments: (script) =>
      run('segments', async () => api.presenterSegments(script.trim())),
    translateSegments: (personaId, segments, targetLanguage, glossary = '') =>
      run('translateSegments', async () =>
        api.translatePresenterSegments(personaId, segments, targetLanguage, glossary),
      ),
  };
}
