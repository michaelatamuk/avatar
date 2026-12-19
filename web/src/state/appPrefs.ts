import { useCallback, useEffect, useState } from 'react';
import {
  APP_CATALOG,
  DEFAULT_PINNED_APP_IDS,
  MAX_PINNED_APPS,
} from '../apps/catalog';

const PINNED_KEY = 'avatar.pinnedApps.v1';
const RECENT_KEY = 'avatar.recentApps.v1';
const EVENT_NAME = 'avatar:app-prefs';
const MAX_RECENT_APPS = 4;

const VALID_APP_IDS = new Set(APP_CATALOG.map((app) => app.id));

function readList(key: string): string[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter(
      (item): item is string => typeof item === 'string' && VALID_APP_IDS.has(item),
    );
  } catch {
    return null;
  }
}

function writeList(key: string, ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    // Storage unavailable: preferences stay in memory for this render only.
  }
  window.dispatchEvent(new Event(EVENT_NAME));
}

export function readPinnedApps(): string[] {
  const stored = readList(PINNED_KEY);
  if (stored === null) return [...DEFAULT_PINNED_APP_IDS];
  return stored.slice(0, MAX_PINNED_APPS);
}

export function togglePinnedApp(appId: string): { pinned: string[]; changed: boolean } {
  if (!VALID_APP_IDS.has(appId)) return { pinned: readPinnedApps(), changed: false };
  const current = readPinnedApps();
  if (current.includes(appId)) {
    const next = current.filter((id) => id !== appId);
    writeList(PINNED_KEY, next);
    return { pinned: next, changed: true };
  }
  if (current.length >= MAX_PINNED_APPS) {
    return { pinned: current, changed: false };
  }
  const next = [...current, appId];
  writeList(PINNED_KEY, next);
  return { pinned: next, changed: true };
}

export function readRecentApps(): string[] {
  return (readList(RECENT_KEY) ?? []).slice(0, MAX_RECENT_APPS);
}

export function recordRecentApp(appId: string): void {
  if (!VALID_APP_IDS.has(appId)) return;
  const current = readRecentApps().filter((id) => id !== appId);
  const next = [appId, ...current].slice(0, MAX_RECENT_APPS);
  const existing = readList(RECENT_KEY);
  if (existing && existing.join('|') === next.join('|')) return;
  writeList(RECENT_KEY, next);
}

function useAppPrefsList(reader: () => string[]): string[] {
  const [ids, setIds] = useState<string[]>(() => reader());
  const refresh = useCallback(() => setIds(reader()), [reader]);
  useEffect(() => {
    refresh();
    window.addEventListener(EVENT_NAME, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(EVENT_NAME, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [refresh]);
  return ids;
}

export function usePinnedApps(): string[] {
  return useAppPrefsList(readPinnedApps);
}

export function useRecentApps(): string[] {
  return useAppPrefsList(readRecentApps);
}
