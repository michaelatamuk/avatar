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
import type { Transcription, VoiceDelivery, VoiceOption } from '../types';

const VOICE_KEY = 'avatar.voice.v1';

export interface VoiceContextValue {
  voiceEnabled: boolean;
  setVoiceEnabled: (enabled: boolean) => void;
  toggleVoice: () => void;
  voices: VoiceOption[];
  defaultVoiceId: string;
  error: string | null;
  clearError: () => void;
  synthesize: (
    text: string,
    language: string,
    personaId?: string,
    voiceId?: string,
    delivery?: VoiceDelivery,
  ) => Promise<Blob>;
  transcribe: (audio: Blob, filename?: string) => Promise<Transcription>;
}

const VoiceContext = createContext<VoiceContextValue | null>(null);

function readVoiceEnabled(): boolean {
  try {
    return window.localStorage.getItem(VOICE_KEY) !== '0';
  } catch {
    return true;
  }
}

export function VoiceProvider({ children }: { children: ReactNode }) {
  const [voiceEnabled, setVoiceEnabledState] = useState(readVoiceEnabled);
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [defaultVoiceId, setDefaultVoiceId] = useState('default');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .voices()
      .then((result) => {
        if (cancelled) return;
        setVoices(result.voices);
        setDefaultVoiceId(result.default_voice || 'default');
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const setVoiceEnabled = useCallback((enabled: boolean) => {
    setVoiceEnabledState(enabled);
    try {
      window.localStorage.setItem(VOICE_KEY, enabled ? '1' : '0');
    } catch {
      // storage unavailable
    }
  }, []);

  const toggleVoice = useCallback(() => {
    setVoiceEnabledState((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(VOICE_KEY, next ? '1' : '0');
      } catch {
        // storage unavailable
      }
      return next;
    });
  }, []);

  const synthesize = useCallback(
    async (
      text: string,
      language: string,
      personaId?: string,
      voiceId?: string,
      delivery?: VoiceDelivery,
    ) => {
      setError(null);
      try {
        return await api.synthesize(text, language, personaId, voiceId, delivery);
      } catch (synthError) {
        setError(
          synthError instanceof Error
            ? synthError.message
            : 'The voice helper is not responding. Text still works.',
        );
        throw synthError;
      }
    },
    [],
  );

  const transcribe = useCallback(async (audio: Blob, filename?: string) => {
    setError(null);
    try {
      return await api.transcribe(audio, filename ?? 'audio.webm');
    } catch (transcribeError) {
      setError(
        transcribeError instanceof Error
          ? transcribeError.message
          : 'Speech recognition is unavailable right now.',
      );
      throw transcribeError;
    }
  }, []);

  const value = useMemo<VoiceContextValue>(
    () => ({
      voiceEnabled,
      setVoiceEnabled,
      toggleVoice,
      voices,
      defaultVoiceId,
      error,
      clearError: () => setError(null),
      synthesize,
      transcribe,
    }),
    [voiceEnabled, setVoiceEnabled, toggleVoice, voices, defaultVoiceId, error, synthesize, transcribe],
  );

  return <VoiceContext.Provider value={value}>{children}</VoiceContext.Provider>;
}

export function useVoice(): VoiceContextValue {
  const context = useContext(VoiceContext);
  if (!context) throw new Error('useVoice must be used inside VoiceProvider');
  return context;
}
