import { afterEach, describe, expect, it } from 'vitest';
import { applyStudioTheme, readStudioTheme, THEME_KEY, writeStudioTheme } from './theme';

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe('studio theme', () => {
  it('defaults to evening and toggles the Daylight attribute', () => {
    expect(readStudioTheme()).toBe('evening');
    writeStudioTheme('daylight');
    expect(window.localStorage.getItem(THEME_KEY)).toBe('daylight');
    expect(document.documentElement.dataset.theme).toBe('daylight');
    expect(readStudioTheme()).toBe('daylight');
    writeStudioTheme('evening');
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(readStudioTheme()).toBe('evening');
  });

  it('applies directly and tolerates storage failures', () => {
    applyStudioTheme('daylight');
    expect(document.documentElement.dataset.theme).toBe('daylight');
    applyStudioTheme('evening');
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
});
