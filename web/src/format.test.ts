import { describe, expect, it } from 'vitest';
import { formatTime, initials, speechLanguage } from './format';

describe('initials', () => {
  it('returns the first upper-case letter', () => {
    expect(initials('nova')).toBe('N');
    expect(initials('  atlas ')).toBe('A');
  });

  it('falls back for empty names', () => {
    expect(initials('')).toBe('A');
    expect(initials('   ')).toBe('A');
  });
});

describe('formatTime', () => {
  it('returns an empty string for an invalid date', () => {
    expect(formatTime('not-a-date')).toBe('');
  });

  it('formats a valid ISO timestamp', () => {
    const formatted = formatTime('2026-12-19T10:14:00Z');
    expect(formatted.length).toBeGreaterThan(0);
  });
});

describe('speechLanguage', () => {
  it('uses an explicit persona language', () => {
    expect(speechLanguage('hello', 'ru-RU')).toBe('ru');
    expect(speechLanguage('你好', 'en')).toBe('en');
  });

  it('detects auto language from script', () => {
    expect(speechLanguage('Привет, как дела?', 'auto')).toBe('ru');
    expect(speechLanguage('你好，世界', 'auto')).toBe('zh');
    expect(speechLanguage('Hello there', 'auto')).toBe('en');
  });
});
