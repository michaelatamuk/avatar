export type StudioTheme = 'evening' | 'daylight';

export const THEME_KEY = 'avatar.theme.v1';

export function readStudioTheme(): StudioTheme {
  try {
    return window.localStorage.getItem(THEME_KEY) === 'daylight' ? 'daylight' : 'evening';
  } catch {
    return 'evening';
  }
}

export function applyStudioTheme(theme: StudioTheme): void {
  if (typeof document === 'undefined') return;
  if (theme === 'daylight') {
    document.documentElement.dataset.theme = 'daylight';
    document.documentElement.style.colorScheme = 'light';
  } else {
    delete document.documentElement.dataset.theme;
    document.documentElement.style.colorScheme = 'dark';
  }
}

export function writeStudioTheme(theme: StudioTheme): void {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // storage unavailable; the theme still applies for this visit
  }
  applyStudioTheme(theme);
}
