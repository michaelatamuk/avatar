import { useCallback, useEffect, useRef, useState } from 'react';

const DEFAULT_MAX_BYTES = 100_000;

export interface DraftOptions {
  maxBytes?: number;
  debounceMs?: number;
}

export function useDraft(
  key: string,
  initialValue = '',
  options: DraftOptions = {},
): [string, (value: string | ((previous: string) => string)) => void, () => void] {
  const { maxBytes = DEFAULT_MAX_BYTES, debounceMs = 250 } = options;
  const [value, setValue] = useState<string>(() => {
    try {
      return window.localStorage.getItem(key) ?? initialValue;
    } catch {
      return initialValue;
    }
  });
  const initialRef = useRef(initialValue);
  const valueRef = useRef(value);
  const timerRef = useRef<number | null>(null);

  const persist = useCallback(
    (next: string) => {
      try {
        if (!next) {
          window.localStorage.removeItem(key);
          return;
        }
        if (next.length * 2 > maxBytes) return;
        window.localStorage.setItem(key, next);
      } catch {
        // storage unavailable or quota exceeded: keep in-memory draft only
      }
    },
    [key, maxBytes],
  );

  const update = useCallback(
    (next: string | ((previous: string) => string)) => {
      const resolved = typeof next === 'function' ? next(valueRef.current) : next;
      valueRef.current = resolved;
      setValue(resolved);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => persist(resolved), debounceMs);
    },
    [persist, debounceMs],
  );

  const clear = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    valueRef.current = initialRef.current;
    setValue(initialRef.current);
    try {
      window.localStorage.removeItem(key);
    } catch {
      // storage unavailable
    }
  }, [key]);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  return [value, update, clear];
}
