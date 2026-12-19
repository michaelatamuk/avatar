import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useDraft } from './useDraft';

afterEach(() => window.localStorage.clear());

describe('useDraft', () => {
  it('restores from localStorage, persists changes and clears', async () => {
    window.localStorage.setItem('draft-key', 'saved draft');
    const { result } = renderHook(() => useDraft('draft-key', 'initial', { debounceMs: 0 }));
    expect(result.current[0]).toBe('saved draft');

    act(() => result.current[1]('new draft'));
    expect(result.current[0]).toBe('new draft');
    await waitFor(() => expect(window.localStorage.getItem('draft-key')).toBe('new draft'));

    act(() => result.current[2]());
    expect(result.current[0]).toBe('initial');
    expect(window.localStorage.getItem('draft-key')).toBeNull();
  });

  it('skips persistence when the draft exceeds maxBytes', () => {
    const { result } = renderHook(() =>
      useDraft('large-key', 'small', { maxBytes: 10, debounceMs: 0 }),
    );
    act(() => result.current[1]('this text is much longer than ten bytes'));
    expect(result.current[0]).toBe('this text is much longer than ten bytes');
    expect(window.localStorage.getItem('large-key')).toBeNull();
  });
});
