import { describe, expect, it } from 'vitest';
import { formatTime, initials } from './format';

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
