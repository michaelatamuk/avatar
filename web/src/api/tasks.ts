import type {
  BackgroundTask,
  SavedNote,
} from '../types';
import { jsonBody, request } from './http';

export const tasksApi = {
  tasks: (params?: { status?: string; personaId?: string }) => {
    const query = new URLSearchParams();
    if (params?.status) query.set('status', params.status);
    if (params?.personaId) query.set('persona_id', params.personaId);
    const suffix = query.toString();
    return request<BackgroundTask[]>(`/api/tasks${suffix ? `?${suffix}` : ''}`);
  },
  taskNotifications: () => request<BackgroundTask[]>('/api/tasks/notifications'),
  createTask: (input: { title: string; due_at: string; persona_id?: string; conversation_id?: string }) =>
    request<BackgroundTask>('/api/tasks', { method: 'POST', ...jsonBody(input) }),
  acknowledgeTask: (taskId: string) =>
    request<BackgroundTask>(`/api/tasks/${taskId}/acknowledge`, { method: 'POST' }),
  cancelTask: (taskId: string) => request<void>(`/api/tasks/${taskId}`, { method: 'DELETE' }),
  notes: () => request<SavedNote[]>('/api/notes'),
  createNote: (content: string, conversationId?: string, messageId?: string) =>
    request<SavedNote>('/api/notes', {
      method: 'POST',
      ...jsonBody({
        content,
        ...(conversationId ? { conversation_id: conversationId } : {}),
        ...(messageId ? { message_id: messageId } : {}),
      }),
    }),
  deleteNote: (noteId: string) =>
    request<void>(`/api/notes/${encodeURIComponent(noteId)}`, { method: 'DELETE' }),
};
