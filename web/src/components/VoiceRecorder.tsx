import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/Icon';

interface VoiceRecorderProps {
  onRecorded: (blob: Blob, filename: string) => void;
  disabled?: boolean;
  maxSeconds?: number;
}

function supportedMime(): string | undefined {
  const preferred = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
  return preferred.find((type) => MediaRecorder.isTypeSupported(type));
}

export function VoiceRecorder({ onRecorded, disabled, maxSeconds = 30 }: VoiceRecorderProps) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const stopRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      recorderRef.current?.stop();
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function start() {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Recording is not supported in this browser — upload an audio file instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = supportedMime();
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setRecording(false);
        setSeconds(0);
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        const chunks = chunksRef.current;
        chunksRef.current = [];
        if (chunks.length === 0) return;
        const type = recorder.mimeType || chunks[0].type || 'audio/webm';
        const extension = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        onRecorded(new Blob(chunks, { type }), `voice-sample.${extension}`);
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setSeconds(0);
      timerRef.current = window.setInterval(() => {
        setSeconds((value) => value + 1);
      }, 1000);
      stopRef.current = () => recorder.stop();
    } catch {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setError('Microphone access was not granted.');
    }
  }

  useEffect(() => {
    if (recording && seconds >= maxSeconds) {
      recorderRef.current?.stop();
    }
  }, [recording, seconds, maxSeconds]);

  return (
    <div className="voice-recorder">
      <button
        type="button"
        className={`ghost-button recorder-button ${recording ? 'is-recording' : ''}`}
        onClick={() => {
          if (recording) recorderRef.current?.stop();
          else void start();
        }}
        disabled={disabled}
        aria-pressed={recording}
      >
        {recording ? (
          <>
            <Icon name="stop" size={14} /> Stop recording ({seconds}s)
          </>
        ) : (
          <>
            <Icon name="record" size={14} /> Record voice sample
          </>
        )}
      </button>
      {recording && (
        <span className="field-hint" role="status">
          Speak clearly for 10–20 seconds, then press stop.
        </span>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
