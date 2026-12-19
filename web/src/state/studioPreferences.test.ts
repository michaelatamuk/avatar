import { afterEach, describe, expect, it } from 'vitest';
import {
  CALM_MODE_DEFAULT_KEY,
  REAL_TALK_DEFAULT_KEY,
  readCalmDefault,
  readRealTalkDefault,
  writeCalmDefault,
  writeRealTalkDefault,
} from './studioPreferences';

afterEach(() => window.localStorage.clear());

describe('studio preference defaults', () => {
  it('reads and writes real talk and calm mode defaults', () => {
    expect(readRealTalkDefault()).toBe(false);
    expect(readCalmDefault()).toBe(false);
    writeRealTalkDefault(true);
    writeCalmDefault(true);
    expect(window.localStorage.getItem(REAL_TALK_DEFAULT_KEY)).toBe('1');
    expect(window.localStorage.getItem(CALM_MODE_DEFAULT_KEY)).toBe('1');
    expect(readRealTalkDefault()).toBe(true);
    expect(readCalmDefault()).toBe(true);
    writeRealTalkDefault(false);
    writeCalmDefault(false);
    expect(readRealTalkDefault()).toBe(false);
    expect(readCalmDefault()).toBe(false);
  });
});
