import type {
  ShareLink,
  SharedConversation,
  SharedMemoir,
  SharedRender,
} from '../types';
import { jsonBody, request } from './http';

export const sharesApi = {
  shares: (resourceType?: string, resourceId?: string) => {
    const params = new URLSearchParams();
    if (resourceType) params.set('resource_type', resourceType);
    if (resourceId) params.set('resource_id', resourceId);
    const query = params.toString();
    return request<ShareLink[]>(`/api/shares${query ? `?${query}` : ''}`);
  },
  createShare: (input: {
    resource_type: 'conversation' | 'render' | 'memoir';
    resource_id: string;
    label?: string;
    password?: string;
    expires_hours?: number;
    max_views?: number;
  }) => request<ShareLink>('/api/shares', { method: 'POST', ...jsonBody(input) }),
  revokeShare: (shareId: string) =>
    request<void>(`/api/shares/${shareId}`, { method: 'DELETE' }),
  share: (token: string, password?: string) =>
    request<SharedConversation | SharedRender | SharedMemoir>(
      `/api/share/${encodeURIComponent(token)}${password ? `?password=${encodeURIComponent(password)}` : ''}`,
    ),
};
