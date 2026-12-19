const CACHE_KEY = 'avatar.libraryCache.v1';

type LibraryCacheBucket = 'clips' | 'notes' | 'tasks';

interface LibraryCache {
  clips?: unknown;
  notes?: unknown;
  tasks?: unknown;
  savedAt?: string;
}

function readAll(): LibraryCache {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as LibraryCache)
      : {};
  } catch {
    return {};
  }
}

/** Read the last saved Library metadata list for offline display (API data is never cached). */
export function readLibraryCache<T>(bucket: LibraryCacheBucket): T | null {
  const all = readAll();
  const value = all[bucket];
  return value === undefined ? null : (value as T);
}

/** Save Library metadata locally so its list stays readable when the studio is offline. */
export function writeLibraryCache(bucket: LibraryCacheBucket, value: unknown): void {
  try {
    const all = readAll();
    all[bucket] = value;
    all.savedAt = new Date().toISOString();
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(all));
  } catch {
    // Storage unavailable or full: live data still works.
  }
}

export function libraryCacheSavedAt(): string | null {
  return readAll().savedAt ?? null;
}
