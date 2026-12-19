import type {
  Memory,
  MemoryCandidate,
} from '../types';
import { jsonBody, request } from './http';

export const memoryApi = {
  memories: (personaId: string) => request<Memory[]>(`/api/personas/${personaId}/memories`),
  memoryCandidates: (personaId: string) =>
    request<MemoryCandidate[]>(`/api/personas/${personaId}/memory-candidates`),
  acceptMemoryCandidate: (personaId: string, candidateId: string, content?: string) =>
    request<Memory>(`/api/personas/${personaId}/memory-candidates/${candidateId}/accept`, {
      method: 'POST',
      ...jsonBody(content === undefined ? {} : { content }),
    }),
  dismissMemoryCandidate: (personaId: string, candidateId: string) =>
    request<void>(`/api/personas/${personaId}/memory-candidates/${candidateId}`, {
      method: 'DELETE',
    }),
  addMemory: (personaId: string, content: string, sourceQuote = '') =>
    request<Memory>(`/api/personas/${personaId}/memories`, {
      method: 'POST',
      ...jsonBody({ content, source_quote: sourceQuote }),
    }),
  updateMemory: (personaId: string, memoryId: string, content: string) =>
    request<Memory>(`/api/personas/${personaId}/memories/${memoryId}`, {
      method: 'PATCH',
      ...jsonBody({ content }),
    }),
  clearMemories: (personaId: string) =>
    request<void>(`/api/personas/${personaId}/memories`, { method: 'DELETE' }),
  deleteMemory: (personaId: string, memoryId: string) =>
    request<void>(`/api/personas/${personaId}/memories/${memoryId}`, { method: 'DELETE' }),
  rememberMessage: (conversationId: string, messageId: string) =>
    request<Memory>(
      `/api/conversations/${conversationId}/messages/${messageId}/remember`,
      { method: 'POST' },
    ),
};
