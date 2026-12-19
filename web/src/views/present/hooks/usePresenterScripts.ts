import { useCallback, useEffect, useState } from 'react';
import { api } from '../../../api';
import type { PresenterScript } from '../../../types';

export interface PresenterScriptsState {
  scripts: PresenterScript[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  save: (input: {
    persona_id: string;
    title?: string;
    script: string;
    style?: string;
    language?: string;
    voice_id?: string;
  }) => Promise<PresenterScript | null>;
  remove: (scriptId: string) => Promise<boolean>;
}

export function usePresenterScripts(personaId: string | null | undefined): PresenterScriptsState {
  const [scripts, setScripts] = useState<PresenterScript[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!personaId) {
      setScripts([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setScripts(await api.presenterScripts(personaId));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load saved scripts.');
    } finally {
      setLoading(false);
    }
  }, [personaId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const save = useCallback<PresenterScriptsState['save']>(async (input) => {
    setError(null);
    try {
      const saved = await api.savePresenterScript(input);
      setScripts((previous) => [saved, ...previous.filter((item) => item.id !== saved.id)]);
      return saved;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the script.');
      return null;
    }
  }, []);

  const remove = useCallback(async (scriptId: string) => {
    setError(null);
    try {
      await api.deletePresenterScript(scriptId);
      setScripts((previous) => previous.filter((item) => item.id !== scriptId));
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not delete the script.');
      return false;
    }
  }, []);

  return { scripts, loading, error, refresh, save, remove };
}
