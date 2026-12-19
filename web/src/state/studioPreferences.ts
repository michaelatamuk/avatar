export const REAL_TALK_DEFAULT_KEY = 'avatar.realTalkDefault';
export const CALM_MODE_DEFAULT_KEY = 'avatar.calm';

function readFlag(key: string, fallback = false): boolean {
  try {
    const value = window.localStorage.getItem(key);
    if (value === null) return fallback;
    return value === '1';
  } catch {
    return fallback;
  }
}

function writeFlag(key: string, value: boolean): void {
  try {
    window.localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // Storage disabled: the preference still applies for this session where wired.
  }
}

export function readRealTalkDefault(): boolean {
  return readFlag(REAL_TALK_DEFAULT_KEY);
}

export function writeRealTalkDefault(value: boolean): void {
  writeFlag(REAL_TALK_DEFAULT_KEY, value);
}

export function readCalmDefault(): boolean {
  return readFlag(CALM_MODE_DEFAULT_KEY);
}

export function writeCalmDefault(value: boolean): void {
  writeFlag(CALM_MODE_DEFAULT_KEY, value);
}
