const GENERAL_KEY = 'avatar.ask.generalThreads.v1';

function read(): string[] {
  try {
    const raw = window.localStorage.getItem(GENERAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function write(ids: string[]): void {
  try {
    window.localStorage.setItem(GENERAL_KEY, JSON.stringify(Array.from(new Set(ids))));
  } catch {
    // storage unavailable; threads still work, without the local marker
  }
}

/** Client-side marker until the backend conversation flag lands (P2-04). */
export function markGeneralThread(conversationId: string): void {
  write([...read(), conversationId]);
}

export function isGeneralThread(conversationId: string | null | undefined): boolean {
  if (!conversationId) return false;
  return read().includes(conversationId);
}

export function unmarkGeneralThread(conversationId: string): void {
  write(read().filter((id) => id !== conversationId));
}

export const GENERAL_THREAD_LABEL = 'Not from your files';
