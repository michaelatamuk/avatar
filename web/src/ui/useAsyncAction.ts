import { useCallback, useRef, useState, type MutableRefObject } from 'react';

export interface AsyncActionOptions<TResult> {
  onSuccess?: (result: TResult) => void;
  onError?: (error: unknown) => void;
  errorMessage?: (error: unknown) => string;
}

export interface AsyncActionResult<TArgs extends unknown[], TResult> {
  run: (...args: TArgs) => Promise<TResult | undefined>;
  loading: boolean;
  error: string | null;
  clearError: () => void;
}

export function defaultErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

/**
 * Standard loading/error convention for view actions. The action is expected to be stable
 * (module-level api call or useCallback); the latest options are read through refs.
 */
export function useAsyncAction<TArgs extends unknown[], TResult>(
  action: (...args: TArgs) => Promise<TResult>,
  options: AsyncActionOptions<TResult> = {},
): AsyncActionResult<TArgs, TResult> {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const optionsRef = useLatest(options);

  const run = useCallback(
    async (...args: TArgs) => {
      setLoading(true);
      setError(null);
      try {
        const result = await action(...args);
        optionsRef.current.onSuccess?.(result);
        return result;
      } catch (caught) {
        const formatter = optionsRef.current.errorMessage ?? defaultErrorMessage;
        setError(formatter(caught));
        optionsRef.current.onError?.(caught);
        return undefined;
      } finally {
        setLoading(false);
      }
    },
    [action, optionsRef],
  );

  const clearError = useCallback(() => setError(null), []);

  return { run, loading, error, clearError };
}

function useLatest<T>(value: T): MutableRefObject<T> {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}
