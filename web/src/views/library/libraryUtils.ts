import type { Conversation, Persona } from '../../types';

export const LIBRARY_TABS = [
  { id: 'clips', label: 'Clips' },
  { id: 'chats', label: 'Chats' },
  { id: 'answers', label: 'Answers' },
  { id: 'notes', label: 'Notes' },
  { id: 'shares', label: 'Shares' },
  { id: 'reminders', label: 'Reminders' },
  { id: 'receipts', label: 'Receipts' },
] as const;

export type LibraryTabId = (typeof LIBRARY_TABS)[number]['id'];

export function normalizeLibraryTab(value: string | null | undefined): LibraryTabId {
  return LIBRARY_TABS.some((tab) => tab.id === value) ? (value as LibraryTabId) : 'clips';
}

const AUDIT_LABELS: Record<string, string> = {
  'conversation.created': 'Conversation created',
  'conversation.deleted': 'Conversation deleted',
  'conversation.message': 'Message sent',
  'conversation.mode_changed': 'Conversation mode changed',
  'persona.created': 'Persona created',
  'persona.updated': 'Persona updated',
  'persona.deleted': 'Persona deleted',
  'render.created': 'Clip render queued',
  'render.completed': 'Clip render finished',
  'render.failed': 'Clip render failed',
  'render.deleted': 'Clip deleted',
  'share.created': 'Share link created',
  'share.revoked': 'Share link revoked',
  'memory.created': 'Memory saved',
  'memory.deleted': 'Memory forgotten',
  'data.forgotten': 'Data forgotten',
  'channel.created': 'Visitor channel created',
  'voice.consent': 'Voice consent recorded',
  'auth.login': 'Signed in',
  'auth.logout': 'Signed out',
  'approval.granted': 'Action approved',
  'approval.denied': 'Action declined',
  'egress.blocked': 'Outbound request blocked',
};

/** Human label first; unknown event names become readable words instead of raw dotted keys. */
export function auditEventLabel(event: string): string {
  if (AUDIT_LABELS[event]) return AUDIT_LABELS[event];
  const words = event.replace(/[._-]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Studio event';
}

export function auditSummary(entry: { event: string; [key: string]: unknown }): string {
  const ignored = new Set(['ts', 'event']);
  const parts = Object.entries(entry)
    .filter(([key, value]) => !ignored.has(key) && value !== null && value !== undefined && value !== '')
    .slice(0, 3)
    .map(([key, value]) => {
      const label = key.replace(/_/g, ' ');
      const rendered =
        typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
          ? String(value)
          : JSON.stringify(value);
      return `${label}: ${rendered.length > 80 ? `${rendered.slice(0, 77)}…` : rendered}`;
    });
  return parts.join(' · ') || 'Recorded in the local audit log.';
}

export function conversationWorkspace(conversation: Pick<Conversation, 'mode' | 'id'>): {
  label: string;
  to: string;
} {
  if (conversation.mode === 'coach') {
    return { label: 'Open in Practice', to: `/practice/s/${encodeURIComponent(conversation.id)}` };
  }
  if (conversation.mode === 'assistant') {
    return { label: 'Open in Ask', to: `/ask/t/${encodeURIComponent(conversation.id)}` };
  }
  return { label: 'Open in Talk', to: '/chat' };
}

export interface ConversationGroup {
  personaId: string;
  personaName: string;
  conversations: Conversation[];
}

/** Groups conversations by persona, newest first inside each group and alphabetical by persona. */
export function groupConversationsByPersona(
  conversations: Conversation[],
  personas: Pick<Persona, 'id' | 'name'>[],
  search = '',
): ConversationGroup[] {
  const query = search.trim().toLowerCase();
  const names = new Map(personas.map((persona) => [persona.id, persona.name]));
  const groups = new Map<string, Conversation[]>();
  for (const conversation of conversations) {
    const personaName = names.get(conversation.persona_id) ?? 'Persona';
    if (query) {
      const haystack = `${conversation.title} ${personaName}`.toLowerCase();
      if (!haystack.includes(query)) continue;
    }
    const list = groups.get(conversation.persona_id) ?? [];
    list.push(conversation);
    groups.set(conversation.persona_id, list);
  }
  return Array.from(groups.entries())
    .map(([personaId, items]) => ({
      personaId,
      personaName: names.get(personaId) ?? 'Persona',
      conversations: items.slice().sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    }))
    .sort((a, b) => a.personaName.localeCompare(b.personaName));
}

export function formatDueDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
