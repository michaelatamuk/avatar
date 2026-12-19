import type {
  Channel,
  ChannelAbility,
} from '../types';
import { jsonBody, request } from './http';

export const channelsApi = {
  channels: (personaId?: string) =>
    request<Channel[]>(
      personaId ? `/api/channels?persona_id=${encodeURIComponent(personaId)}` : '/api/channels',
    ),
  createChannel: (input: {
    persona_id: string;
    name: string;
    title?: string;
    welcome?: string;
    allowed_origins?: string;
    allowed_cidrs?: string;
    rate_limit_per_minute?: number;
    max_concurrent?: number;
    voice_enabled?: boolean;
    abilities?: ChannelAbility[];
  }) => request<Channel>('/api/channels', { method: 'POST', ...jsonBody(input) }),
  updateChannel: (
    channelId: string,
    patch: Partial<{
      name: string;
      title: string;
      welcome: string;
      allowed_origins: string;
      allowed_cidrs: string;
      rate_limit_per_minute: number;
      max_concurrent: number;
      active: boolean;
      voice_enabled: boolean;
      abilities: ChannelAbility[];
    }>,
  ) => request<Channel>(`/api/channels/${channelId}`, { method: 'PATCH', ...jsonBody(patch) }),
  rotateChannel: (channelId: string) =>
    request<Channel>(`/api/channels/${channelId}/rotate`, { method: 'POST' }),
  deleteChannel: (channelId: string) =>
    request<void>(`/api/channels/${channelId}`, { method: 'DELETE' }),
};
