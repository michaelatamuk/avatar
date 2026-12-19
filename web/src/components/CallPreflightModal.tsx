import { useEffect, useState } from 'react';
import { api } from '../api';

interface CallPreflightModalProps {
  onClose: () => void;
  canStartCall: boolean;
  startHint?: string;
  onStartCall?: () => void;
}

interface CheckResult {
  ok: boolean;
  message: string;
}

interface TransportInfo {
  mode: string;
  sample_rate: number;
  format: string;
  channels: number;
  barge_in: boolean;
  vad: string;
  turn_server_configured: boolean;
  notes: string;
}

export function CallPreflightModal({
  onClose,
  canStartCall,
  startHint,
  onStartCall,
}: CallPreflightModalProps) {
  const [transport, setTransport] = useState<TransportInfo | null>(null);
  const [transportError, setTransportError] = useState<string | null>(null);
  const [pingBusy, setPingBusy] = useState(false);
  const [pingResult, setPingResult] = useState<CheckResult | null>(null);
  const [micBusy, setMicBusy] = useState(false);
  const [micResult, setMicResult] = useState<CheckResult | null>(null);
  const [audioBusy, setAudioBusy] = useState(false);
  const [audioResult, setAudioResult] = useState<CheckResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .liveTransport()
      .then((info) => {
        if (!cancelled) setTransport(info);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setTransportError(
            loadError instanceof Error ? loadError.message : 'Could not load transport info.',
          );
        }
      });
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  async function testConnection() {
    if (pingBusy) return;
    setPingBusy(true);
    setPingResult(null);
    const outcome = await new Promise<CheckResult>((resolve) => {
      let settled = false;
      let socket: WebSocket | null = null;
      let start = 0;
      let sent = 0;
      const samples: number[] = [];
      const finish = (result: CheckResult) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        try {
          socket?.close();
        } catch {
          // already closed
        }
        resolve(result);
      };
      const timer = window.setTimeout(
        () => finish({ ok: false, message: 'Timed out reaching the live call service.' }),
        7000,
      );
      try {
        socket = new WebSocket(api.livePingUrl());
      } catch {
        finish({ ok: false, message: 'Could not open a WebSocket to the live call service.' });
        return;
      }
      socket.onopen = () => {
        start = performance.now();
        socket?.send(JSON.stringify({ type: 'ping', t: start }));
      };
      socket.onmessage = (event) => {
        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        if (payload.type !== 'pong') return;
        const rtt = Math.max(0, performance.now() - start);
        samples.push(rtt);
        sent += 1;
        if (sent < 2) {
          start = performance.now();
          socket?.send(JSON.stringify({ type: 'ping', t: start }));
          return;
        }
        const average = samples.reduce((total, value) => total + value, 0) / samples.length;
        finish({
          ok: true,
          message: `Live connection works — average round trip ${Math.round(average)} ms.`,
        });
      };
      socket.onerror = () => {
        finish({
          ok: false,
          message: 'Live connection failed — check the network, HTTPS/WSS or proxy settings.',
        });
      };
      socket.onclose = () => {
        finish({
          ok: false,
          message: 'The live connection closed before the latency check finished.',
        });
      };
    });
    setPingResult(outcome);
    setPingBusy(false);
  }

  async function testMicrophone() {
    if (micBusy) return;
    setMicBusy(true);
    setMicResult(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicResult({
        ok: false,
        message: 'Microphone capture is not supported here (HTTPS or localhost is required).',
      });
      setMicBusy(false);
      return;
    }
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const AudioContextClass = window.AudioContext;
      context = new AudioContextClass();
      if (context.state === 'suspended') await context.resume().catch(() => undefined);
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      await new Promise<void>((resolve) => window.setTimeout(resolve, 300));
      const samples = new Uint8Array(analyser.fftSize);
      analyser.getByteTimeDomainData(samples);
      let peak = 0;
      for (let index = 0; index < samples.length; index += 1) {
        peak = Math.max(peak, Math.abs(samples[index] - 128));
      }
      stream.getTracks().forEach((track) => track.stop());
      await context.close().catch(() => undefined);
      setMicResult({
        ok: true,
        message:
          peak > 2
            ? 'Microphone works — input detected (test stream was discarded).'
            : 'Microphone works — silence detected; move closer to the mic when you talk.',
      });
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      if (context) await context.close().catch(() => undefined);
      setMicResult({
        ok: false,
        message: 'Microphone permission was not granted or no microphone is available.',
      });
    } finally {
      setMicBusy(false);
    }
  }

  async function testAudioOutput() {
    if (audioBusy) return;
    setAudioBusy(true);
    setAudioResult(null);
    let context: AudioContext | null = null;
    try {
      const AudioContextClass = window.AudioContext;
      context = new AudioContextClass();
      await context.resume().catch(() => undefined);
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 523.25;
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.08, context.currentTime + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.35);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.38);
      await new Promise<void>((resolve) => window.setTimeout(resolve, 420));
      await context.close().catch(() => undefined);
      setAudioResult({ ok: true, message: 'Audio output worked — device sound is unlocked.' });
    } catch {
      if (context) await context.close().catch(() => undefined);
      setAudioResult({
        ok: false,
        message: 'Audio output test failed — check your speakers/headphones or browser audio.',
      });
    } finally {
      setAudioBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal preflight-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="preflight-title"
      >
        <div className="modal-head">
          <div>
            <p className="eyebrow">Call check · preflight</p>
            <h2 id="preflight-title">Can I connect?</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <p className="field-hint">
          Quick local checks before a live call: WebSocket round trip, microphone permission and
          input, and audio output. Nothing is recorded or uploaded. On iPhone/iPad keep the tab in
          the foreground; if audio is interrupted by app switching, the call shows a reconnect
          banner.
        </p>

        <div className="preflight-transport">
          <span className="field-label">Call transport</span>
          {transportError ? (
            <p className="form-error" role="alert">
              {transportError}
            </p>
          ) : !transport ? (
            <p className="field-hint">Checking server transport…</p>
          ) : (
            <p className="field-hint preflight-transport-copy">
              <strong>{transport.mode}</strong> · {transport.sample_rate} Hz {transport.format}{' '}
              {transport.channels === 1 ? 'mono' : `${transport.channels} ch`} ·{' '}
              {transport.vad} VAD · barge-in {transport.barge_in ? 'on' : 'off'} ·{' '}
              {transport.turn_server_configured
                ? 'TURN configured'
                : 'TURN not required for WebSocket transport'}
            </p>
          )}
        </div>

        <div className="preflight-grid">
          <div className="preflight-card">
            <strong>Live connection</strong>
            <p className="field-hint">Measures two ping/pong round trips over WebSocket.</p>
            <button
              type="button"
              className="ghost-button small-button"
              onClick={() => void testConnection()}
              disabled={pingBusy}
            >
              {pingBusy ? 'Checking…' : 'Test connection'}
            </button>
            {pingResult && (
              <p className={pingResult.ok ? 'preflight-ok' : 'form-error'} role="status">
                {pingResult.message}
              </p>
            )}
          </div>
          <div className="preflight-card">
            <strong>Microphone</strong>
            <p className="field-hint">Requests permission and samples level briefly, then stops.</p>
            <button
              type="button"
              className="ghost-button small-button"
              onClick={() => void testMicrophone()}
              disabled={micBusy}
            >
              {micBusy ? 'Checking…' : 'Test microphone'}
            </button>
            {micResult && (
              <p className={micResult.ok ? 'preflight-ok' : 'form-error'} role="status">
                {micResult.message}
              </p>
            )}
          </div>
          <div className="preflight-card">
            <strong>Audio output</strong>
            <p className="field-hint">Plays a short 0.35 s tone to unlock and verify playback.</p>
            <button
              type="button"
              className="ghost-button small-button"
              onClick={() => void testAudioOutput()}
              disabled={audioBusy}
            >
              {audioBusy ? 'Playing…' : 'Play test tone'}
            </button>
            {audioResult && (
              <p className={audioResult.ok ? 'preflight-ok' : 'form-error'} role="status">
                {audioResult.message}
              </p>
            )}
          </div>
        </div>

        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={onClose}>
            Close
          </button>
          {onStartCall && (
            <button
              type="button"
              className="primary-button"
              onClick={onStartCall}
              disabled={!canStartCall}
              title={!canStartCall ? startHint : 'Start a live call now'}
            >
              Start live call
            </button>
          )}
        </div>
        {!canStartCall && startHint && <p className="field-hint">{startHint}</p>}
      </div>
    </div>
  );
}
