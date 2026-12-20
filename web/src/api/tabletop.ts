import { request } from './http';
import type { ScribeResult } from './scribe';

export interface TabletopNpcPreset {
  id: string;
  name: string;
  role: string;
  traits: string[];
  hook: string;
  voice_hint: string;
}

export interface TabletopNpc {
  id: string;
  name: string;
  role: string;
}

export interface TabletopInventoryEntry {
  item: string;
  quantity: number;
  note: string;
}

export interface TabletopNote {
  id: string;
  title: string;
  text: string;
  at: string;
}

export interface TabletopLogEntry {
  type: string;
  at: string;
  label?: string;
  notation?: string;
  total?: number;
  rolls?: number[];
  kept?: number[];
  item?: string;
  action?: string;
  quantity?: number;
  title?: string;
  text?: string;
  source?: string;
  npc_name?: string;
  npc_id?: string;
}

export interface TabletopIllustration {
  id: string;
  kind: 'scene' | 'portrait' | string;
  npc_id: string;
  prompt: string;
  image_id: string;
  image_url: string;
  generator: string;
  label: string;
  note: string;
  created_at: string;
}

export interface TabletopAmbience {
  id: string;
  clip_id: string;
  title: string;
  prompt: string;
  preset: string;
  duration: number;
  audio_url: string;
  generator: string;
  label: string;
  note: string;
  created_at: string;
}

export interface TabletopCampaign {
  id: string;
  name: string;
  created_at: string;
  npcs: TabletopNpc[];
  inventory: TabletopInventoryEntry[];
  notes: TabletopNote[];
  log: TabletopLogEntry[];
  scribe?: ScribeResult | null;
  rules: string;
  illustrations?: TabletopIllustration[];
  ambience?: TabletopAmbience[];
}

export function tabletopNpcs(): Promise<{ npcs: TabletopNpcPreset[]; rules: string }> {
  return request<{ npcs: TabletopNpcPreset[]; rules: string }>('/api/tabletop/npcs');
}

export function tabletopCampaigns(): Promise<{ campaigns: TabletopCampaign[] }> {
  return request<{ campaigns: TabletopCampaign[] }>('/api/tabletop/campaigns');
}

export function tabletopCampaign(campaignId: string): Promise<TabletopCampaign> {
  return request<TabletopCampaign>(
    `/api/tabletop/campaigns/${encodeURIComponent(campaignId)}`,
  );
}

export function createTabletopCampaign(input: {
  name: string;
  npcs: string[];
}): Promise<TabletopCampaign> {
  return request<TabletopCampaign>('/api/tabletop/campaigns', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: input.name, npcs: input.npcs }),
  });
}

export function updateTabletopCampaign(
  campaignId: string,
  input: { name: string },
): Promise<TabletopCampaign> {
  return request<TabletopCampaign>(
    `/api/tabletop/campaigns/${encodeURIComponent(campaignId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: input.name }),
    },
  );
}

export function scribeTabletopCampaign(campaignId: string): Promise<TabletopCampaign> {
  return request<TabletopCampaign>(
    `/api/tabletop/campaigns/${encodeURIComponent(campaignId)}/scribe`,
    { method: 'POST' },
  );
}

export function deleteTabletopCampaign(campaignId: string): Promise<void> {
  return request<void>(`/api/tabletop/campaigns/${encodeURIComponent(campaignId)}`, {
    method: 'DELETE',
  });
}

export function rollTabletopDice(
  campaignId: string,
  input: { notation: string; label?: string },
): Promise<TabletopLogEntry> {
  return request<TabletopLogEntry>(
    `/api/tabletop/campaigns/${encodeURIComponent(campaignId)}/roll`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notation: input.notation, label: input.label ?? '' }),
    },
  );
}

export function updateTabletopInventory(
  campaignId: string,
  input: { action: 'add' | 'remove'; item: string; quantity: number; note?: string },
): Promise<{
  campaign_id: string;
  inventory: TabletopInventoryEntry[];
  last: TabletopLogEntry;
}> {
  return request(
    `/api/tabletop/campaigns/${encodeURIComponent(campaignId)}/inventory`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: input.action,
        item: input.item,
        quantity: input.quantity,
        note: input.note ?? '',
      }),
    },
  );
}

export function tabletopTurn(
  campaignId: string,
  input: { action: string; npcId?: string },
): Promise<TabletopLogEntry> {
  return request<TabletopLogEntry>(
    `/api/tabletop/campaigns/${encodeURIComponent(campaignId)}/turn`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: input.action, npc_id: input.npcId ?? '' }),
    },
  );
}

export function addTabletopNote(
  campaignId: string,
  input: { title?: string; text: string },
): Promise<TabletopNote> {
  return request<TabletopNote>(
    `/api/tabletop/campaigns/${encodeURIComponent(campaignId)}/notes`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: input.title ?? '', text: input.text }),
    },
  );
}

export function deleteTabletopNote(campaignId: string, noteId: string): Promise<void> {
  return request<void>(
    `/api/tabletop/campaigns/${encodeURIComponent(campaignId)}/notes/${encodeURIComponent(noteId)}`,
    { method: 'DELETE' },
  );
}

export function tabletopIllustrate(
  campaignId: string,
  input: { prompt: string; kind: 'scene' | 'portrait'; npcId?: string },
): Promise<TabletopCampaign> {
  const body: { prompt: string; kind: 'scene' | 'portrait'; npc_id?: string } = {
    prompt: input.prompt,
    kind: input.kind,
  };
  if (input.npcId) body.npc_id = input.npcId;
  return request<TabletopCampaign>(
    `/api/tabletop/campaigns/${encodeURIComponent(campaignId)}/illustrations`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
}

export function tabletopAmbience(
  campaignId: string,
  input: { prompt: string; preset?: string; duration?: number },
): Promise<TabletopCampaign> {
  const body: { prompt: string; preset?: string; duration?: number } = {
    prompt: input.prompt,
  };
  if (input.preset !== undefined) body.preset = input.preset;
  if (input.duration !== undefined) body.duration = input.duration;
  return request<TabletopCampaign>(
    `/api/tabletop/campaigns/${encodeURIComponent(campaignId)}/ambience`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
}
