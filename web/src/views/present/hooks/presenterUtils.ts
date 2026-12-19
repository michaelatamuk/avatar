import { useDraft } from '../../../state/useDraft';

export interface PresenterDraftState {
  brief: string;
  setBrief: (value: string | ((previous: string) => string)) => void;
  script: string;
  setScript: (value: string | ((previous: string) => string)) => void;
  clearBrief: () => void;
  clearScript: () => void;
}

/** Drafts/brief autosave for the Present studio (per persona, stored locally). */
export function usePresenterDraft(storageKey: string, initialScript = ''): PresenterDraftState {
  const [brief, setBrief, clearBrief] = useDraft(`${storageKey}:brief`, '');
  const [script, setScript, clearScript] = useDraft(`${storageKey}:script`, initialScript);
  return { brief, setBrief, script, setScript, clearBrief, clearScript };
}
