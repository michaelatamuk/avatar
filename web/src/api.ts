import type {
  ApprovalResponse,
  ChatResponse,
  Conversation,
  ConversationDetail,
  Memory,
  Meta,
  Persona,
  PersonaCreateInput,
  SavedNote,
  Transcription,
  VoicesResponse,
  VoiceStatus,
} from './types';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function ensureOk(response: Response): Promise<void> {
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = (await response.json()) as { detail?: unknown };
      if (typeof body.detail === 'string') {
        message = body.detail;
      }
    } catch {
      // Keep the generic message for non-JSON errors.
    }
    throw new ApiError(message, response.status);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  await ensureOk(response);
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

function jsonBody(value: unknown): RequestInit {
  return {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  };
}

export const api = {
  meta: () => request<Meta>('/api/meta'),
  personas: () => request<Persona[]>('/api/personas'),
  createPersona: (input: PersonaCreateInput) =>
    request<Persona>('/api/personas', { method: 'POST', ...jsonBody(input) }),
  persona: (personaId: string) => request<Persona>(`/api/personas/${personaId}`),
  updatePersona: (personaId: string, patch: Partial<PersonaCreateInput>) =>
    request<Persona>(`/api/personas/${personaId}`, { method: 'PATCH', ...jsonBody(patch) }),
  voices: () => request<VoicesResponse>('/api/voices'),
  draftPresenter: (personaId: string, brief: string) =>
    request<{ script: string }>('/api/presenter/draft', {
      method: 'POST',
      ...jsonBody({ persona_id: personaId, brief }),
    }),
  memories: (personaId: string) => request<Memory[]>(`/api/personas/${personaId}/memories`),
  addMemory: (personaId: string, content: string) =>
    request<Memory>(`/api/personas/${personaId}/memories`, {
      method: 'POST',
      ...jsonBody({ content }),
    }),
  deleteMemory: (personaId: string, memoryId: string) =>
    request<void>(`/api/personas/${personaId}/memories/${memoryId}`, { method: 'DELETE' }),
  uploadPersonaPhoto: async (personaId: string, file: File) => {
    const form = new FormData();
    form.append('photo', file);
    return request<Persona>(`/api/personas/${personaId}/photo`, {
      method: 'POST',
      body: form,
    });
  },
  deletePersona: (personaId: string) =>
    request<void>(`/api/personas/${personaId}`, { method: 'DELETE' }),
  uploadPersonaVoice: async (personaId: string, file: File, consent: boolean) => {
    const form = new FormData();
    form.append('voice_sample', file);
    form.append('consent', consent ? 'true' : 'false');
    return request<Persona>(`/api/personas/${personaId}/voice`, {
      method: 'POST',
      body: form,
    });
  },
  deletePersonaVoice: (personaId: string) =>
    request<void>(`/api/personas/${personaId}/voice`, { method: 'DELETE' }),
  conversations: () => request<Conversation[]>('/api/conversations'),
  conversation: (id: string) => request<ConversationDetail>(`/api/conversations/${id}`),
  createConversation: (personaId: string) =>
    request<Conversation>(
      '/api/conversations',
      { method: 'POST', ...jsonBody({ persona_id: personaId }) },
    ),
  sendMessage: (conversationId: string, content: string) =>
    request<ChatResponse>(
      `/api/conversations/${conversationId}/messages`,
      { method: 'POST', ...jsonBody({ content }) },
    ),
  approveAction: (conversationId: string, approved: boolean) =>
    request<ApprovalResponse>(
      `/api/conversations/${conversationId}/approvals`,
      { method: 'POST', ...jsonBody({ approved }) },
    ),
  notes: () => request<SavedNote[]>('/api/notes'),
  deleteNote: (noteId: string) =>
    request<void>(`/api/notes/${encodeURIComponent(noteId)}`, { method: 'DELETE' }),
  voiceStatus: () => request<VoiceStatus>('/api/voice/status'),
  synthesize: async (
    text: string,
    language: string,
    personaId?: string,
    voiceId?: string,
  ): Promise<Blob> => {
    const response = await fetch('/api/tts', {
      method: 'POST',
      ...jsonBody({
        text,
        language,
        persona_id: personaId ?? null,
        voice_id: voiceId ?? 'default',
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
  ): Promise<Blob> => {
    const response = await fetch(`/api/personas/${personaId}/video`, {
      method: 'POST',
      ...jsonBody({ text, language, voice_id: voiceId ?? 'default' }),
    });
    await ensureOk(response);
    return response.blob();
  },
};
