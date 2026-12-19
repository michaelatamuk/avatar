import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api } from '../api';

export interface PreflightState {
  status: 'idle' | 'checking' | 'ready' | 'error';
  error: string | null;
  transport: Record<string, unknown> | null;
}

export interface ActiveCall {
  conversationId: string;
}

export interface LiveCallContextValue {
  activeCall: ActiveCall | null;
  preflight: PreflightState;
  runPreflight: () => Promise<boolean>;
  resetPreflight: () => void;
  openCall: (conversationId: string) => void;
  closeCall: () => void;
}

const LiveCallContext = createContext<LiveCallContextValue | null>(null);

export function LiveCallProvider({ children }: { children: ReactNode }) {
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const [preflight, setPreflight] = useState<PreflightState>({
    status: 'idle',
    error: null,
    transport: null,
  });
  const socketRef = useRef<WebSocket | null>(null);

  const closeCall = useCallback(() => {
    const socket = socketRef.current;
    socketRef.current = null;
    if (socket && socket.readyState <= 1) {
      try {
        socket.close();
      } catch {
        // ignore already-closed sockets
      }
    }
    setActiveCall(null);
  }, []);

  const openCall = useCallback(
    (conversationId: string) => {
      closeCall();
      if (typeof WebSocket !== 'undefined') {
        try {
          socketRef.current = new WebSocket(api.liveSocketUrl(conversationId));
        } catch {
          socketRef.current = null;
        }
      }
      setActiveCall({ conversationId });
    },
    [closeCall],
  );

  const runPreflight = useCallback(async () => {
    setPreflight({ status: 'checking', error: null, transport: null });
    try {
      const transport = await api.liveTransport();
      setPreflight({
        status: 'ready',
        error: null,
        transport: transport as unknown as Record<string, unknown>,
      });
      return true;
    } catch (preflightError) {
      setPreflight({
        status: 'error',
        error: preflightError instanceof Error ? preflightError.message : 'Live call is unavailable.',
        transport: null,
      });
      return false;
    }
  }, []);

  useEffect(
    () => () => {
      const socket = socketRef.current;
      socketRef.current = null;
      if (socket && socket.readyState <= 1) {
        try {
          socket.close();
        } catch {
          // ignore
        }
      }
    },
    [],
  );

  const value = useMemo<LiveCallContextValue>(
    () => ({
      activeCall,
      preflight,
      runPreflight,
      resetPreflight: () => setPreflight({ status: 'idle', error: null, transport: null }),
      openCall,
      closeCall,
    }),
    [activeCall, preflight, runPreflight, openCall, closeCall],
  );

  return <LiveCallContext.Provider value={value}>{children}</LiveCallContext.Provider>;
}

export function useLiveCall(): LiveCallContextValue {
  const context = useContext(LiveCallContext);
  if (!context) throw new Error('useLiveCall must be used inside LiveCallProvider');
  return context;
}
