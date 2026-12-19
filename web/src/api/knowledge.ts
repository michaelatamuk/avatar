import type {
  KnowledgeDocument,
} from '../types';
import { request } from './http';

export const knowledgeApi = {
  knowledgeDocuments: (personaId: string) =>
    request<KnowledgeDocument[]>(`/api/personas/${personaId}/knowledge`),
  knowledgeStatus: () =>
    request<{ configured: boolean; model: string; provider: string }>(
      '/api/knowledge/status',
    ),
  uploadKnowledgeDocument: (personaId: string, file: File, title = '') => {
    const form = new FormData();
    if (title.trim()) form.append('title', title.trim());
    form.append('file', file, file.name);
    return request<KnowledgeDocument>(`/api/personas/${personaId}/knowledge`, {
      method: 'POST',
      body: form,
    });
  },
  deleteKnowledgeDocument: (personaId: string, documentId: string) =>
    request<void>(`/api/personas/${personaId}/knowledge/${documentId}`, {
      method: 'DELETE',
    }),
};
