import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { LOCALE_OPTIONS, MESSAGES, type Locale } from './messages';

const LOCALE_KEY = 'avatar.locale.v1';

function readLocale(): Locale {
  try {
    const stored = window.localStorage.getItem(LOCALE_KEY);
    if (stored === 'ru' || stored === 'zh' || stored === 'en') return stored;
  } catch {
    // storage unavailable; English remains the safe default
  }
  return 'en';
}

export function translate(locale: Locale, key: string, vars?: Record<string, string>): string {
  const template = MESSAGES[locale]?.[key] ?? MESSAGES.en[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => vars[name] ?? `{${name}}`);
}

interface I18nValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: string, vars?: Record<string, string>) => string;
  options: typeof LOCALE_OPTIONS;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => readLocale());

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(LOCALE_KEY, next);
    } catch {
      // the choice still applies for this visit
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = next === 'zh' ? 'zh-CN' : next;
    }
  }, []);

  const value = useMemo<I18nValue>(
    () => ({
      locale,
      setLocale,
      t: (key, vars) => translate(locale, key, vars),
      options: LOCALE_OPTIONS,
    }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

const fallback: I18nValue = {
  locale: 'en',
  setLocale: () => undefined,
  t: (key, vars) => translate('en', key, vars),
  options: LOCALE_OPTIONS,
};

export function useI18n(): I18nValue {
  return useContext(I18nContext) ?? fallback;
}
