import { describe, expect, it } from 'vitest';
import { formatTime, initials, speechLanguage, splitSpeech } from './format';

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

describe('splitSpeech', () => {
  it('returns no chunks for empty or markup-only text', () => {
    expect(splitSpeech('   ')).toEqual([]);
    expect(splitSpeech('```code```')).toEqual([]);
  });

  it('splits long replies into sentence chunks under the limit', () => {
    const text =
      'First sentence here. Second sentence follows! Third one asks a question? Fourth closes it.';
    const chunks = splitSpeech(text, 40);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.length <= 40)).toBe(true);
    expect(chunks.join(' ')).toContain('First sentence');
    expect(chunks.join(' ')).toContain('Fourth closes it');
  });

  it('strips markdown, links and code fences', () => {
    const chunks = splitSpeech(
      'Hello **world**! See [docs](https://example.com) and `code` here.\n```js\nhidden()\n```',
    );
    expect(chunks.join(' ')).toBe('Hello world! See docs and code here.');
  });

  it('hard-splits very long words', () => {
    const chunks = splitSpeech('x'.repeat(450), 180);
    expect(chunks.length).toBe(3);
    expect(chunks.every((chunk) => chunk.length <= 180)).toBe(true);
  });

  it('splits long sentences at natural clause boundaries', () => {
    const text =
      'First part of a long sentence, second part continues the thought, and the third part closes it.';
    const chunks = splitSpeech(text, 40);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.length <= 40)).toBe(true);
    expect(chunks[0]).toContain('First part');
  });
});
