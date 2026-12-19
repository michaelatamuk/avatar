import type {
  ApprovalResponse,
  ChatResponse,
  Conversation,
  ConversationDetail,
} from '../types';
import { ensureOk, jsonBody, request } from './http';

export const conversationApi = {
  conversations: () => request<Conversation[]>('/api/conversations'),
  conversation: (id: string) => request<ConversationDetail>(`/api/conversations/${id}`),
  createConversation: (personaId: string) =>
    request<Conversation>(
      '/api/conversations',
      { method: 'POST', ...jsonBody({ persona_id: personaId }) },
    ),
  sendMessage: (
    conversationId: string,
    content: string,
    outOfCharacter = false,
    workspace?: string,
    generalKnowledge = false,
  ) =>
    request<ChatResponse>(
      `/api/conversations/${conversationId}/messages`,
      {
        method: 'POST',
        ...jsonBody({
          content,
          out_of_character: outOfCharacter,
          ...(workspace ? { workspace } : {}),
          ...(generalKnowledge ? { general_knowledge: true } : {}),
        }),
      },
    ),
  approveAction: (conversationId: string, approved: boolean, args?: Record<string, unknown>) =>
    request<ApprovalResponse>(
      `/api/conversations/${conversationId}/approvals`,
      {
        method: 'POST',
        ...jsonBody(args ? { approved, arguments: args } : { approved }),
      },
    ),
  renameConversation: (conversationId: string, title: string) =>
    request<Conversation>(`/api/conversations/${conversationId}`, {
      method: 'PATCH',
      ...jsonBody({ title }),
    }),
  deleteConversation: (conversationId: string) =>
    request<void>(`/api/conversations/${conversationId}`, { method: 'DELETE' }),
  lookAtImage: (conversationId: string, image: File | Blob, prompt: string, consent: boolean) => {
    const form = new FormData();
    form.append('image', image, image instanceof File ? image.name : 'image.jpg');
    form.append('prompt', prompt);
    form.append('consent', consent ? 'true' : 'false');
    return request<ChatResponse>(`/api/conversations/${conversationId}/look`, {
      method: 'POST',
      body: form,
    });
  },
  exportConversation: async (
    conversationId: string,
    format: 'md' | 'json' | 'txt' | 'zip' | 'srt' | 'vtt',
  ): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch(`/api/conversations/${conversationId}/export?format=${format}`);
    await ensureOk(response);
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    return { blob: await response.blob(), filename: match?.[1] ?? `conversation.${format}` };
  },
};
