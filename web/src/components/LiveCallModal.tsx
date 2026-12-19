import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { Persona } from '../types';
import { Modal } from '../ui/Modal';
import { Icon } from '../ui/Icon';

interface LiveCallModalProps {
  persona: Persona;
  conversationId: string;
  onClose: () => void;
  onTurnSaved?: () => void;
}

type CallState = 'connecting' | 'listening' | 'thinking' | 'speaking' | 'ended' | 'error';

interface Caption {
  role: 'user' | 'assistant';
  text: string;
  mood?: string;
}

interface WakeLockLike {
  release(): Promise<void>;
  addEventListener?(type: string, listener: () => void): void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request(type: 'screen'): Promise<WakeLockLike>;
  };
}

const STATE_LABEL: Record<CallState, string> = {
  connecting: 'Connecting…',
  listening: 'Your turn — speak now',
  thinking: 'One moment…',
  speaking: 'Speaking…',
  ended: 'Call ended',
  error: 'Call unavailable',
};

const STATE_HINT: Partial<Record<CallState, string>> = {
  connecting: 'Allow the microphone if your browser asks.',
  listening: 'Just say hi. Pause when you finish and the reply will play.',
  thinking: 'Making the voice reply — about 30 seconds with your saved voice.',
  speaking: 'Listen — or start talking to interrupt.',
};

function resampleTo16k(input: Float32Array, inputRate: number): Int16Array {
  if (inputRate === 16000) {
    const output = new Int16Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      const value = Math.max(-1, Math.min(1, input[i]));
      output[i] = value < 0 ? value * 0x8000 : value * 0x7fff;
    }
    return output;
  }
  const ratio = inputRate / 16000;
  const length = Math.max(1, Math.floor(input.length / ratio));
  const output = new Int16Array(length);
  for (let i = 0; i < length; i += 1) {
    const source = input[Math.floor(i * ratio)] ?? 0;
    const value = Math.max(-1, Math.min(1, source));
    output[i] = value < 0 ? value * 0x8000 : value * 0x7fff;
  }
  return output;
}

function rmsOf(samples: Float32Array): number {
  let total = 0;
  for (let i = 0; i < samples.length; i += 1) total += samples[i] * samples[i];
  return Math.sqrt(total / Math.max(1, samples.length));
}

export function LiveCallModal({ persona, conversationId, onClose, onTurnSaved }: LiveCallModalProps) {
  const [callState, setCallState] = useState<CallState>('connecting');
  const [waitSeconds, setWaitSeconds] = useState(0);
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [level, setLevel] = useState(0);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const socketRef = useRef<WebSocket | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const stateRef = useRef<CallState>('connecting');
  const bargeRef = useRef(false);
  const speechFramesRef = useRef(0);
  const closedRef = useRef(false);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const wakeLockRef = useRef<WakeLockLike | null>(null);
  const reconnectAudioRef = useRef<() => Promise<void>>(async () => undefined);

  const setPhase = useCallback((phase: CallState) => {
    stateRef.current = phase;
    setCallState(phase);
  }, []);

  const stopPlayback = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.onplaying = null;
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    const lock = wakeLockRef.current;
    wakeLockRef.current = null;
    if (lock) void lock.release().catch(() => undefined);
  }, []);

  const cleanup = useCallback(() => {
    closedRef.current = true;
    stopPlayback();
    releaseWakeLock();
    reconnectAudioRef.current = async () => undefined;
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // already disconnected
      }
      processorRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (contextRef.current) {
      void contextRef.current.close().catch(() => undefined);
      contextRef.current = null;
    }
    const socket = socketRef.current;
    socketRef.current = null;
    if (socket && socket.readyState <= WebSocket.OPEN) socket.close();
  }, [releaseWakeLock, stopPlayback]);

  useEffect(() => {
    const socket = new WebSocket(api.liveSocketUrl(conversationId));
    socket.binaryType = 'arraybuffer';
    socketRef.current = socket;

    async function requestWakeLock() {
      try {
        const nav = navigator as unknown as NavigatorWithWakeLock;
        if (!nav.wakeLock || document.visibilityState !== 'visible' || wakeLockRef.current) {
          return;
        }
        const sentinel = await nav.wakeLock.request('screen');
        wakeLockRef.current = sentinel;
        sentinel.addEventListener?.('release', () => {
          if (wakeLockRef.current === sentinel) wakeLockRef.current = null;
        });
      } catch {
        // Wake Lock is optional and may be denied (battery saver, unsupported browser)
      }
    }

    function attachAudioPipeline(stream: MediaStream) {
      const AudioContextClass = window.AudioContext;
      // Always capture at the device's native rate: forcing 16 kHz on Android/iOS can yield
      // silent or badly resampled buffers. resampleTo16k converts each frame for the server.
      let context: AudioContext;
      try {
        context = new AudioContextClass();
      } catch {
        context = new AudioContextClass({ sampleRate: 48000 });
      }
      contextRef.current = context;
      context.addEventListener('statechange', () => {
        if (closedRef.current) return;
        const state = String(context.state);
        if (state === 'running') {
          setAudioBlocked(false);
        } else if (state === 'suspended' || state === 'interrupted') {
          setAudioBlocked(true);
        }
      });
      const source = context.createMediaStreamSource(stream);
      const processor = context.createScriptProcessor(2048, 1, 1);
      processorRef.current = processor;
      const sink = context.createGain();
      sink.gain.value = 0;
      processor.onaudioprocess = (audioEvent) => {
        const input = audioEvent.inputBuffer.getChannelData(0);
        const rms = rmsOf(input);
        setLevel((previous) => previous * 0.7 + rms * 0.3);
        const activeSocket = socketRef.current;
        if (stateRef.current === 'speaking' && rms > 0.045) {
          speechFramesRef.current += 1;
          if (speechFramesRef.current >= 2 && !bargeRef.current) {
            bargeRef.current = true;
            stopPlayback();
            if (activeSocket && activeSocket.readyState === WebSocket.OPEN) {
              activeSocket.send(JSON.stringify({ type: 'interrupt' }));
            }
            setPhase('listening');
          }
        } else {
          speechFramesRef.current = 0;
        }
        if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN) return;
        // Some mobile browsers report a nominal sampleRate while running at a multiple
        // (for example 16000 vs 48000); fall back to the actual output if it looks off.
        const inputRate = context.sampleRate > 0 ? context.sampleRate : 48000;
        const pcm = resampleTo16k(input, inputRate);
        if (pcm.byteLength > 0) activeSocket.send(pcm.buffer);
      };
      source.connect(processor);
      processor.connect(sink);
      sink.connect(context.destination);
      if (String(context.state) === 'suspended') {
        void context.resume().catch(() => undefined);
      }
      if (String(context.state) !== 'running' && String(context.state) !== 'suspended') {
        setAudioBlocked(true);
      }
    }

    async function reconnectAudio() {
      if (closedRef.current) return;
      try {
        const existing = contextRef.current;
        if (existing) {
          await Promise.race([
            existing.resume().catch(() => undefined),
            new Promise<void>((resolve) => window.setTimeout(resolve, 700)),
          ]);
          if (String(existing.state) === 'running') {
            if (audioRef.current && audioRef.current.paused && audioRef.current.src) {
              await audioRef.current.play().catch(() => undefined);
            }
            setAudioBlocked(false);
            await requestWakeLock();
            return;
          }
          try {
            processorRef.current?.disconnect();
          } catch {
            // already disconnected
          }
          contextRef.current = null;
          await existing.close().catch(() => undefined);
        }
        let stream = streamRef.current;
        if (!stream || stream.getAudioTracks().every((track) => track.readyState !== 'live')) {
          if (!navigator.mediaDevices?.getUserMedia) {
            setError('Microphone capture is not supported in this browser.');
            return;
          }
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          });
          streamRef.current = stream;
        }
        attachAudioPipeline(stream);
        const context = contextRef.current;
        if (context && String(context.state) === 'suspended') {
          await Promise.race([
            context.resume().catch(() => undefined),
            new Promise<void>((resolve) => window.setTimeout(resolve, 700)),
          ]);
        }
        if (context && String(context.state) !== 'running') {
          setAudioBlocked(true);
          return;
        }
        if (audioRef.current && audioRef.current.paused && audioRef.current.src) {
          await audioRef.current.play().catch(() => undefined);
        }
        setAudioBlocked(false);
        await requestWakeLock();
        if (socket.readyState !== WebSocket.OPEN) {
          setError('The live connection closed while the app was in the background. End the call and start again.');
          setPhase('error');
        }
      } catch {
        setAudioBlocked(true);
      }
    }
    reconnectAudioRef.current = reconnectAudio;

    function handleVisibilityChange() {
      if (closedRef.current || document.visibilityState !== 'visible') return;
      void requestWakeLock();
      const context = contextRef.current;
      if (context && String(context.state) !== 'running') {
        setAudioBlocked(true);
      } else if (socket.readyState !== WebSocket.OPEN) {
        setError('The live connection was interrupted. End the call and start again.');
        setPhase('error');
      } else if (audioRef.current && audioRef.current.paused && audioRef.current.src) {
        setAudioBlocked(true);
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);

    socket.onopen = () => {
      setError(null);
    };
    socket.onmessage = (event) => {
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      const type = payload.type;
      if (type === 'state') {
        const phase = String(payload.state) as CallState;
        if (phase === 'listening') bargeRef.current = false;
        setPhase(phase);
      } else if (type === 'reply') {
        const userText = String(payload.user_text ?? '');
        const assistantText = String(payload.text ?? '');
        const emotion = typeof payload.emotion === 'string' ? payload.emotion : 'neutral';
        const gesture = typeof payload.gesture === 'string' ? payload.gesture : 'none';
        const mood = [
          emotion !== 'neutral' ? emotion : '',
          gesture !== 'none' ? gesture.replace('_', ' ') : '',
        ]
          .filter(Boolean)
          .join(' · ');
        setCaptions((previous) => [
          ...previous,
          { role: 'user', text: userText },
          { role: 'assistant', text: assistantText, mood },
        ]);
        bargeRef.current = false;
        onTurnSaved?.();
        if (payload.moderated === true) {
          setError('This reply cannot be spoken under the current moderation policy.');
          setPhase('listening');
          return;
        }
        const audioData = typeof payload.audio === 'string' ? payload.audio : null;
        if (audioData) {
          const bytes = Uint8Array.from(atob(audioData), (char) => char.charCodeAt(0));
          const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
          audioUrlRef.current = url;
          const audio = new Audio(url);
          audioRef.current = audio;
          const turnId = payload.turn_id;
          audio.onplaying = () => setAudioBlocked(false);
          audio.onended = () => {
            if (audioUrlRef.current === url) {
              URL.revokeObjectURL(url);
              audioUrlRef.current = null;
            }
            if (audioRef.current === audio) audioRef.current = null;
            if (!closedRef.current && socket.readyState === WebSocket.OPEN) {
              socket.send(JSON.stringify({ type: 'playback_done', turn_id: turnId }));
            }
          };
          audio.onerror = () => {
            if (!closedRef.current) setPhase('listening');
          };
          void audio.play().catch(() => {
            // Audio playback may be blocked after an app switch on iOS: keep the reply and let
            // the user tap "reconnect audio" so the pending playback can finish.
            if (!closedRef.current) setAudioBlocked(true);
          });
        } else if (!closedRef.current) {
          setPhase('listening');
        }
      } else if (type === 'interrupted') {
        stopPlayback();
        bargeRef.current = true;
        setPhase('listening');
      } else if (type === 'notice') {
        setError(
          String(payload.text ?? "I didn't catch that - try speaking a little closer to the microphone."),
        );
        if (!closedRef.current) setPhase('listening');
      } else if (type === 'error') {
        setError(String(payload.detail ?? 'Live call error'));
        setPhase('error');
      }
    };
    socket.onerror = () => {
      if (!closedRef.current) {
        setError('Could not reach the live call service.');
        setPhase('error');
      }
    };
    socket.onclose = () => {
      if (!closedRef.current && stateRef.current !== 'error') {
        stateRef.current = 'ended';
        setCallState('ended');
      }
    };

    async function startMicrophone() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Microphone capture is not supported in this browser.');
        setPhase('error');
        return;
      }
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        }
        if (closedRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        attachAudioPipeline(stream);
        const context = contextRef.current;
        if (context && String(context.state) === 'suspended') {
          await context.resume().catch(() => undefined);
        }
        if (context && String(context.state) !== 'running') {
          setAudioBlocked(true);
        }
        await requestWakeLock();
      } catch {
        setError('Microphone access was not granted — allow the mic to start a live call.');
        setPhase('error');
      }
    }
    void startMicrophone();

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      cleanup();
    };
  }, [conversationId, cleanup, onTurnSaved, setPhase, stopPlayback]);

  useEffect(() => {
    const node = transcriptRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [captions]);

  useEffect(() => {
    if (callState !== 'thinking') {
      setWaitSeconds(0);
      return undefined;
    }
    setWaitSeconds(0);
    const timer = window.setInterval(() => setWaitSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [callState]);

  useEffect(() => {
    return () => cleanup();
  }, [cleanup]);

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    streamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !next;
    });
  }

  const [confirmEnd, setConfirmEnd] = useState(false);

  function endCall() {
    cleanup();
    setPhase('ended');
    onClose();
  }

  const active = callState === 'listening' || callState === 'thinking' || callState === 'speaking';

  function requestEnd() {
    if (active && !confirmEnd) {
      setConfirmEnd(true);
      return;
    }
    endCall();
  }

  const headline =
    callState === 'speaking' ? `${persona.name} is speaking…` : STATE_LABEL[callState];
  const baseHint =
    callState === 'listening' && muted
      ? 'Microphone is muted — tap Unmute mic to talk.'
      : STATE_HINT[callState];
  const hint =
    baseHint && callState === 'thinking' && waitSeconds > 0
      ? `${baseHint} (${waitSeconds}s)`
      : baseHint;

  return (
    <Modal titleId="live-title" className="live-modal live-call" onClose={requestEnd}>
        <div className="modal-head">
          <div>
            <p className="eyebrow">Live call</p>
            <h2 id="live-title">Talk with {persona.name}</h2>
          </div>
          <button type="button" className="icon-button" onClick={requestEnd} aria-label="End call">
            <Icon name="close" size={18} />
          </button>
        </div>
        {audioBlocked && (
          <div className="live-audio-banner" role="alert">
            <span>Audio paused after switching apps.</span>
            <button
              type="button"
              className="primary-button small-button"
              onClick={() => void reconnectAudioRef.current()}
            >
              Reconnect audio
            </button>
          </div>
        )}
        <div className={`live-call-stage live-state-${callState}`} role="status" aria-live="polite">
          <div className={`live-call-orb ${active ? 'is-live' : ''}`.trim()} aria-hidden="true">
            <span className="live-call-orb-ring" />
            <span className="live-call-orb-core">{persona.name.slice(0, 1).toUpperCase()}</span>
          </div>
          <p className="live-call-headline">
            <span className={`status-dot ${active ? 'is-live' : ''}`} />
            {headline}
          </p>
          {hint && <p className="live-call-hint">{hint}</p>}
          <div className="live-wave" aria-hidden="true">
            <span style={{ transform: `scaleY(${Math.min(1, 0.15 + level * 8)})` }} />
            <span style={{ transform: `scaleY(${Math.min(1, 0.15 + level * 6)})` }} />
            <span style={{ transform: `scaleY(${Math.min(1, 0.15 + level * 10)})` }} />
            <span style={{ transform: `scaleY(${Math.min(1, 0.15 + level * 7)})` }} />
            <span style={{ transform: `scaleY(${Math.min(1, 0.15 + level * 9)})` }} />
          </div>
        </div>
        {captions.length > 0 && (
          <div className="live-transcript" ref={transcriptRef} aria-label="Live captions">
            {captions.map((caption, index) => (
              <p key={index} className={`live-caption live-caption-${caption.role}`}>
                <strong>{caption.role === 'user' ? 'You' : persona.name}:</strong> {caption.text}
                {caption.mood && <span className="live-mood">{caption.mood}</span>}
              </p>
            ))}
          </div>
        )}
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {captions.length > 0
            ? `${captions[captions.length - 1].role === 'user' ? 'You' : persona.name}: ${captions[captions.length - 1].text}`
            : ''}
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {confirmEnd && active && (
          <div className="end-call-confirm" role="alert">
            <p>End this live call? The microphone will stop and the call will be closed.</p>
            <div className="modal-actions">
              <button
                type="button"
                className="ghost-button"
                onClick={() => setConfirmEnd(false)}
              >
                Keep talking
              </button>
              <button type="button" className="primary-button" onClick={endCall}>
                End call
              </button>
            </div>
          </div>
        )}
        <div className="modal-actions live-call-actions">
          <button type="button" className="ghost-button" onClick={toggleMute} disabled={!active}>
            {muted ? 'Unmute mic' : 'Mute mic'}
          </button>
          <button type="button" className="primary-button" onClick={requestEnd}>
            End call
          </button>
        </div>
        <details className="live-call-tips">
          <summary>Tips for a better call</summary>
          <p>
            Headphones help {persona.name} not hear the speakers. Just start talking to interrupt.
            Each finished turn saves to this conversation. On iPhone/iPad keep this tab in front;
            if audio pauses after switching apps, tap Reconnect audio.
          </p>
        </details>
    </Modal>
  );
}
