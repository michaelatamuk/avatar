export interface ActiveRecorder {
  stop(): Promise<Blob>;
  pause(): void;
  resume(): void;
  cancel(): void;
  stream: MediaStream | null;
}

/**
 * Start microphone recording only after an explicit user gesture (permission gate lives in
 * the calling view). Uses the browser's default audio track and MediaRecorder when available.
 */
export async function startAudioRecording(): Promise<ActiveRecorder> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone recording is not available in this browser. Type instead.');
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    const message =
      error instanceof Error && error.name === 'NotAllowedError'
        ? 'Microphone permission was declined. Type instead, or allow the microphone in the browser.'
        : 'No microphone was found. Type instead, or check your device settings.';
    throw new Error(message);
  }
  if (typeof MediaRecorder === 'undefined') {
    stream.getTracks().forEach((track) => track.stop());
    throw new Error('Audio recording is not supported in this browser. Type instead.');
  }
  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) chunks.push(event.data);
  };
  recorder.start();
  const cleanup = () => {
    stream.getTracks().forEach((track) => track.stop());
  };
  return {
    stream,
    stop: () =>
      new Promise<Blob>((resolve) => {
        const finish = () => {
          cleanup();
          resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
        };
        if (recorder.state === 'inactive') {
          finish();
          return;
        }
        recorder.onstop = finish;
        recorder.stop();
      }),
    pause: () => {
      if (recorder.state === 'recording') recorder.pause();
    },
    resume: () => {
      if (recorder.state === 'paused') recorder.resume();
    },
    cancel: () => {
      try {
        if (recorder.state !== 'inactive') {
          recorder.onstop = null;
          recorder.stop();
        }
      } finally {
        cleanup();
      }
    },
  };
}

/** Lightweight input-level meter (0..1) for the big record control; no-op when unavailable. */
export function startLevelMeter(
  stream: MediaStream | null,
  onLevel: (level: number) => void,
): () => void {
  if (!stream || typeof AudioContext === 'undefined') return () => undefined;
  const audioContext = new AudioContext();
  const source = audioContext.createMediaStreamSource(stream);
  const analyser = audioContext.createAnalyser();
  analyser.fftSize = 256;
  source.connect(analyser);
  const data = new Uint8Array(analyser.frequencyBinCount);
  let frame = 0;
  let stopped = false;
  const tick = () => {
    if (stopped) return;
    analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (const value of data) {
      const normalized = (value - 128) / 128;
      sum += normalized * normalized;
    }
    onLevel(Math.min(1, Math.sqrt(sum / data.length) * 3));
    frame = window.requestAnimationFrame(tick);
  };
  tick();
  return () => {
    stopped = true;
    window.cancelAnimationFrame(frame);
    try {
      source.disconnect();
      void audioContext.close();
    } catch {
      // ignore teardown failures
    }
  };
}
