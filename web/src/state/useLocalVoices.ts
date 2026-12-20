import { useEffect, useState } from 'react';
import { voiceApi } from '../api/voice';
import type { VoiceOption } from '../types';

export interface LocalVoicesState {
  voices: VoiceOption[];
  voiceId: string;
  setVoiceId: (value: string) => void;
}

/** Loads the local voice worker's presets and picks its default voice when available. */
export function useLocalVoices(): LocalVoicesState {
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [voiceId, setVoiceId] = useState('default');

  useEffect(() => {
    let cancelled = false;
    voiceApi
      .voices()
      .then((result) => {
        if (cancelled) return;
        const list = Array.isArray(result.voices) ? result.voices : [];
        setVoices(list);
        setVoiceId(result.default_voice || list[0]?.id || 'default');
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  return { voices, voiceId, setVoiceId };
}
