import type {
  VoiceDelivery,
  Transcription,
  VoicesResponse,
  VoiceStatus,
} from '../types';
import { ensureOk, jsonBody, request } from './http';

export const voiceApi = {
  voices: () => request<VoicesResponse>('/api/voices'),
  voiceStatus: () => request<VoiceStatus>('/api/voice/status'),
  synthesize: async (
    text: string,
    language: string,
    personaId?: string,
    voiceId?: string,
    delivery?: VoiceDelivery,
  ): Promise<Blob> => {
    const response = await fetch('/api/tts', {
      method: 'POST',
      ...jsonBody({
        text,
        language,
        persona_id: personaId ?? null,
        voice_id: voiceId ?? 'default',
        emotion: delivery?.emotion ?? 'neutral',
        intensity: delivery?.intensity ?? 0.5,
      }),
    });
    await ensureOk(response);
    return response.blob();
  },
  transcribe: (audio: Blob, filename: string) => {
    const form = new FormData();
    form.append('audio', audio, filename);
    return request<Transcription>('/api/stt', { method: 'POST', body: form });
  },
  renderVideo: async (
    personaId: string,
    text: string,
    language: string,
    voiceId?: string,
    delivery?: VoiceDelivery,
    aspect?: string,
    captions?: string,
  ): Promise<Blob> => {
    const response = await fetch(`/api/personas/${personaId}/video`, {
      method: 'POST',
      ...jsonBody({
        text,
        language,
        voice_id: voiceId ?? 'default',
        emotion: delivery?.emotion ?? 'neutral',
        intensity: delivery?.intensity ?? 0.5,
        aspect: aspect ?? 'original',
        captions: captions ?? 'none',
      }),
    });
    await ensureOk(response);
    return response.blob();
  },
  liveSocketUrl: (conversationId: string) => {
    const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
    return `${scheme}://${window.location.host}/api/conversations/${conversationId}/live`;
  },
  livePingUrl: () => {
    const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
    return `${scheme}://${window.location.host}/api/live/ping`;
  },
  liveTransport: () =>
    request<{
      mode: string;
      sample_rate: number;
      format: string;
      channels: number;
      barge_in: boolean;
      vad: string;
      turn_server_configured: boolean;
      notes: string;
    }>('/api/live/transport'),
};
