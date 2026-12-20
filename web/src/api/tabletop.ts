import { request } from './http';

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

export interface TabletopCampaign {
  id: string;
  name: string;
  created_at: string;
  npcs: TabletopNpc[];
  inventory: TabletopInventoryEntry[];
  notes: TabletopNote[];
  log: TabletopLogEntry[];
  rules: string;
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
