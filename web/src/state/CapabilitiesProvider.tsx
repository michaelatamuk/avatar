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
import { providerStatusLabel } from '../providerLabel';
import type { AuthStatus, Meta, VoiceStatus } from '../types';

export interface CapabilitiesContextValue {
  loading: boolean;
  error: string | null;
  meta: Meta | null;
  voiceStatus: VoiceStatus | null;
  auth: AuthStatus | null;
  liveTransport: Record<string, unknown> | null;
  mock: boolean;
  providerLabel: string;
  voiceReady: boolean;
  lipsyncReady: boolean;
  rendererAvailable: boolean;
  whyUnavailable: {
    voice: string | null;
    lipsync: string | null;
    renderer: string | null;
  };
  refresh: () => Promise<void>;
}

const CapabilitiesContext = createContext<CapabilitiesContextValue | null>(null);

export function CapabilitiesProvider({ children }: { children: ReactNode }) {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus | null>(null);
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [liveTransport, setLiveTransport] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [metaResult, voiceResult, authResult, transportResult] = await Promise.all([
        api.meta(),
        api.voiceStatus().catch(() => null),
        api.authStatus().catch(() => null),
        api.liveTransport().catch(() => null),
      ]);
      setMeta(metaResult);
      setVoiceStatus(voiceResult);
      setAuth(authResult);
      setLiveTransport(transportResult as Record<string, unknown> | null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load studio state.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // The voice worker can be briefly busy while it renders audio; a single failed first check
  // must not leave Hold to speak / Audio replies disabled. Re-check periodically and on focus.
  useEffect(() => {
    let cancelled = false;
    const refreshVoice = () => {
      api
        .voiceStatus()
        .then((result) => {
          if (!cancelled && result) setVoiceStatus(result);
        })
        .catch(() => undefined);
    };
    const timer = window.setInterval(refreshVoice, 10000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshVoice();
    };
    window.addEventListener('focus', refreshVoice);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshVoice);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const value = useMemo<CapabilitiesContextValue>(() => {
    const voiceReady = Boolean(voiceStatus?.available && voiceStatus.tts);
    const lipsyncReady = Boolean(voiceStatus?.available && voiceStatus.lipsync);
    const rendererAvailable = lipsyncReady;
    return {
      loading,
      error,
      meta,
      voiceStatus,
      auth,
      liveTransport,
      mock: meta?.provider.mock ?? true,
      providerLabel: providerStatusLabel(meta?.provider),
      voiceReady,
      lipsyncReady,
      rendererAvailable,
      whyUnavailable: {
        voice: voiceReady
          ? null
          : voiceStatus?.configured && !voiceStatus.available
            ? 'The voice helper is configured but not reachable.'
            : meta?.capabilities.reasons?.voice ?? 'Add the voice helper to hear replies aloud.',
        lipsync: lipsyncReady
          ? null
          : meta?.capabilities.reasons?.renderer ?? 'Connect the voice worker and MuseTalk renderer for lip-sync video.',
        renderer:
          rendererAvailable
            ? null
            : meta?.capabilities.reasons?.renderer ?? 'The video renderer is not connected.',
      },
      refresh,
    };
  }, [loading, error, meta, voiceStatus, auth, liveTransport, refresh]);

  return <CapabilitiesContext.Provider value={value}>{children}</CapabilitiesContext.Provider>;
}

export function useCapabilities(): CapabilitiesContextValue {
  const context = useContext(CapabilitiesContext);
  if (!context) throw new Error('useCapabilities must be used inside CapabilitiesProvider');
  return context;
}
