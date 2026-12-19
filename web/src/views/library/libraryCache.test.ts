import { afterEach, describe, expect, it } from 'vitest';
import { libraryCacheSavedAt, readLibraryCache, writeLibraryCache } from './libraryCache';

afterEach(() => window.localStorage.clear());

describe('libraryCache', () => {
  it('saves and reads Library metadata lists by bucket', () => {
    expect(readLibraryCache('clips')).toBeNull();
    writeLibraryCache('clips', [{ id: 'job-1', title: 'Course intro' }]);
    writeLibraryCache('notes', [{ id: 'note-1', content: 'Story idea' }]);
    expect(readLibraryCache<{ id: string }[]>('clips')).toEqual([{ id: 'job-1', title: 'Course intro' }]);
    expect(readLibraryCache<{ id: string }[]>('notes')).toEqual([{ id: 'note-1', content: 'Story idea' }]);
    expect(libraryCacheSavedAt()).toBeTruthy();
  });

  it('falls back safely when cached or stored JSON is corrupt', () => {
    window.localStorage.setItem('avatar.libraryCache.v1', '{broken');
    expect(readLibraryCache('clips')).toBeNull();
    expect(libraryCacheSavedAt()).toBeNull();
    writeLibraryCache('tasks', [{ id: 'task-1' }]);
    expect(readLibraryCache<{ id: string }[]>('tasks')).toEqual([{ id: 'task-1' }]);
  });
});
