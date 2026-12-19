import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { Persona } from '../types';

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

const STATE_LABEL: Record<CallState, string> = {
  connecting: 'Connecting…',
  listening: 'Listening…',
  thinking: 'Thinking…',
  speaking: 'Speaking — start talking to interrupt',
  ended: 'Call ended',
  error: 'Call unavailable',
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
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [level, setLevel] = useState(0);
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

  const setPhase = useCallback((phase: CallState) => {
    stateRef.current = phase;
    setCallState(phase);
  }, []);

  const stopPlayback = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
  }, []);

  const cleanup = useCallback(() => {
    closedRef.current = true;
    stopPlayback();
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
  }, [stopPlayback]);

  useEffect(() => {
    const socket = new WebSocket(api.liveSocketUrl(conversationId));
    socket.binaryType = 'arraybuffer';
    socketRef.current = socket;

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
        const audioData = typeof payload.audio === 'string' ? payload.audio : null;
        if (audioData) {
          const bytes = Uint8Array.from(atob(audioData), (char) => char.charCodeAt(0));
          const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
          audioUrlRef.current = url;
          const audio = new Audio(url);
          audioRef.current = audio;
          const turnId = payload.turn_id;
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
            if (!closedRef.current) setPhase('listening');
          });
        } else if (!closedRef.current) {
          setPhase('listening');
        }
      } else if (type === 'interrupted') {
        stopPlayback();
        bargeRef.current = true;
        setPhase('listening');
      } else if (type === 'notice') {
        setError(String(payload.text ?? 'I did not catch that.'));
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
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        if (closedRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const AudioContextClass = window.AudioContext;
        let context: AudioContext;
        try {
          context = new AudioContextClass({ sampleRate: 16000 });
        } catch {
          context = new AudioContextClass();
        }
        if (context.state === 'suspended') {
          await context.resume().catch(() => undefined);
        }
        contextRef.current = context;
        const source = context.createMediaStreamSource(stream);
        const processor = context.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;
        const sink = context.createGain();
        sink.gain.value = 0;
        processor.onaudioprocess = (audioEvent) => {
          const input = audioEvent.inputBuffer.getChannelData(0);
          const rms = rmsOf(input);
          setLevel((previous) => previous * 0.7 + rms * 0.3);
          if (stateRef.current === 'speaking' && rms > 0.045) {
            speechFramesRef.current += 1;
            if (speechFramesRef.current >= 2 && !bargeRef.current) {
              bargeRef.current = true;
              stopPlayback();
              socket.send(JSON.stringify({ type: 'interrupt' }));
              setPhase('listening');
            }
          } else {
            speechFramesRef.current = 0;
          }
          if (socket.readyState !== WebSocket.OPEN) return;
          const pcm = resampleTo16k(input, context.sampleRate);
          socket.send(pcm.buffer);
        };
        source.connect(processor);
        processor.connect(sink);
        sink.connect(context.destination);
      } catch {
        setError('Microphone access was not granted — allow the mic to start a live call.');
        setPhase('error');
      }
    }
    void startMicrophone();

    return () => cleanup();
  }, [conversationId, cleanup, onTurnSaved, setPhase, stopPlayback]);

  useEffect(() => {
    const node = transcriptRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [captions]);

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

  function endCall() {
    cleanup();
    setPhase('ended');
    onClose();
  }

  const active = callState === 'listening' || callState === 'thinking' || callState === 'speaking';

  return (
    <div className="modal-backdrop" role="presentation">
      <div className="modal live-modal" role="dialog" aria-modal="true" aria-labelledby="live-title">
        <div className="modal-head">
          <div>
            <p className="eyebrow">Live call · audio-first</p>
            <h2 id="live-title">Talk with {persona.name}</h2>
          </div>
          <button type="button" className="icon-button" onClick={endCall} aria-label="End call">
            ✕
          </button>
        </div>
        <div className={`live-state live-state-${callState}`} role="status" aria-live="polite">
          <span className={`status-dot ${active ? 'is-live' : ''}`} />
          {STATE_LABEL[callState]}
        </div>
        <p className="field-hint">
          Headphones are recommended so {persona.name} doesn&apos;t hear the speakers. Just start
          talking to interrupt while they speak. Each finished turn is saved to this conversation.
        </p>
        <div className="live-wave" aria-hidden="true">
          <span style={{ transform: `scaleY(${Math.min(1, 0.15 + level * 8)})` }} />
          <span style={{ transform: `scaleY(${Math.min(1, 0.15 + level * 6)})` }} />
          <span style={{ transform: `scaleY(${Math.min(1, 0.15 + level * 10)})` }} />
          <span style={{ transform: `scaleY(${Math.min(1, 0.15 + level * 7)})` }} />
          <span style={{ transform: `scaleY(${Math.min(1, 0.15 + level * 9)})` }} />
        </div>
        <div className="live-transcript" ref={transcriptRef} aria-label="Live captions">
          {captions.length === 0 ? (
            <p className="field-hint">Say something — your words will appear here as captions.</p>
          ) : (
            captions.map((caption, index) => (
              <p key={index} className={`live-caption live-caption-${caption.role}`}>
                <strong>{caption.role === 'user' ? 'You' : persona.name}:</strong> {caption.text}
                {caption.mood && <span className="live-mood">{caption.mood}</span>}
              </p>
            ))
          )}
        </div>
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
        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={toggleMute} disabled={!active}>
            {muted ? 'Unmute mic' : 'Mute mic'}
          </button>
          <button type="button" className="primary-button" onClick={endCall}>
            End call
          </button>
        </div>
      </div>
    </div>
  );
}
