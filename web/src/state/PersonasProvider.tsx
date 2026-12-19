import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api } from '../api';
import type { Persona, PersonaCreateInput } from '../types';

const ACTIVE_KEY = 'avatar.activePersona.v1';

export interface PersonasContextValue {
  personas: Persona[];
  activePersonaId: string | null;
  activePersona: Persona | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  selectPersona: (personaId: string) => void;
  createPersona: (input: PersonaCreateInput) => Promise<Persona>;
  updatePersona: (personaId: string, patch: Partial<PersonaCreateInput>) => Promise<Persona>;
  deletePersona: (personaId: string) => Promise<void>;
  uploadPersonaPhoto: (personaId: string, file: File | Blob, filename?: string) => Promise<Persona>;
  deletePersonaPhoto: (personaId: string) => Promise<Persona>;
  uploadPersonaVoice: (personaId: string, file: File | Blob, consent: boolean, filename?: string) => Promise<Persona>;
  deletePersonaVoice: (personaId: string) => Promise<Persona>;
}

const PersonasContext = createContext<PersonasContextValue | null>(null);

function readStoredActive(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_KEY);
  } catch {
    return null;
  }
}

export function PersonasProvider({ children }: { children: ReactNode }) {
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [activePersonaId, setActivePersonaId] = useState<string | null>(() => readStoredActive());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await api.personas();
      setPersonas(items);
      setActivePersonaId((current) => {
        const valid = current && items.some((persona) => persona.id === current);
        const next = valid ? current : (items[0]?.id ?? null);
        try {
          if (next) window.localStorage.setItem(ACTIVE_KEY, next);
        } catch {
          // storage unavailable
        }
        return next;
      });
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load personas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const selectPersona = useCallback((personaId: string) => {
    setActivePersonaId(personaId);
    try {
      window.localStorage.setItem(ACTIVE_KEY, personaId);
    } catch {
      // storage unavailable
    }
  }, []);

  const createPersona = useCallback(async (input: PersonaCreateInput) => {
    const created = await api.createPersona(input);
    setPersonas((previous) => [...previous, created]);
    selectPersona(created.id);
    return created;
  }, [selectPersona]);

  const updatePersona = useCallback(async (personaId: string, patch: Partial<PersonaCreateInput>) => {
    const updated = await api.updatePersona(personaId, patch);
    setPersonas((previous) => previous.map((item) => (item.id === personaId ? updated : item)));
    return updated;
  }, []);

  const deletePersona = useCallback(async (personaId: string) => {
    await api.deletePersona(personaId);
    setPersonas((previous) => {
      const remaining = previous.filter((item) => item.id !== personaId);
      setActivePersonaId((current) => (current === personaId ? remaining[0]?.id ?? null : current));
      return remaining;
    });
  }, []);

  const uploadPersonaPhoto = useCallback(async (personaId: string, file: File | Blob, filename = 'photo.jpg') => {
    const updated = await api.uploadPersonaPhoto(personaId, file, filename);
    setPersonas((previous) => previous.map((item) => (item.id === personaId ? updated : item)));
    return updated;
  }, []);

  const deletePersonaPhoto = useCallback(async (personaId: string) => {
    const updated = await api.deletePersonaPhoto(personaId);
    setPersonas((previous) => previous.map((item) => (item.id === personaId ? updated : item)));
    return updated;
  }, []);

  const uploadPersonaVoice = useCallback(
    async (personaId: string, file: File | Blob, consent: boolean, filename = 'voice.webm') => {
      const updated = await api.uploadPersonaVoice(personaId, file, consent, filename);
      setPersonas((previous) => previous.map((item) => (item.id === personaId ? updated : item)));
      return updated;
    },
    [],
  );

  const deletePersonaVoice = useCallback(async (personaId: string) => {
    await api.deletePersonaVoice(personaId);
    const updated = await api.persona(personaId);
    setPersonas((previous) => previous.map((item) => (item.id === personaId ? updated : item)));
    return updated;
  }, []);

  const value = useMemo<PersonasContextValue>(
    () => ({
      personas,
      activePersonaId,
      activePersona: personas.find((persona) => persona.id === activePersonaId) ?? null,
      loading,
      error,
      refresh,
      selectPersona,
      createPersona,
      updatePersona,
      deletePersona,
      uploadPersonaPhoto,
      deletePersonaPhoto,
      uploadPersonaVoice,
      deletePersonaVoice,
    }),
    [
      personas,
      activePersonaId,
      loading,
      error,
      refresh,
      selectPersona,
      createPersona,
      updatePersona,
      deletePersona,
      uploadPersonaPhoto,
      deletePersonaPhoto,
      uploadPersonaVoice,
      deletePersonaVoice,
    ],
  );

  return <PersonasContext.Provider value={value}>{children}</PersonasContext.Provider>;
}

export function usePersonas(): PersonasContextValue {
  const context = useContext(PersonasContext);
  if (!context) throw new Error('usePersonas must be used inside PersonasProvider');
  return context;
}

/** Optional variant for screens that can still work without the provider (for example in isolation). */
export function usePersonasOptional(): PersonasContextValue | null {
  return useContext(PersonasContext);
}
