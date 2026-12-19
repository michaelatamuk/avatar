/** Shared HTTP core for all API domain modules (P1-16). */

export class ApiError extends Error {
  status: number;
  detail?: unknown;

  constructor(message: string, status: number, detail?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

export interface JsonBodyOptions {
  headers?: HeadersInit;
}

export function jsonBody(value: unknown, options: JsonBodyOptions = {}): RequestInit {
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  return {
    headers,
    body: JSON.stringify(value),
  };
}

export async function ensureOk(response: Response): Promise<void> {
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    let detail: unknown;
    try {
      const body = (await response.json()) as { detail?: unknown };
      detail = body.detail;
      if (typeof body.detail === 'string') {
        message = body.detail;
      }
    } catch {
      // Keep the generic message for non-JSON errors.
    }
    throw new ApiError(message, response.status, detail);
  }
}

/**
 * Fetch JSON with normalized errors. `AbortSignal` is forwarded through `init.signal`; aborts
 * propagate as AbortError so callers can distinguish cancellation from a failed request.
 */
export async function request<T>(
  path: string,
  init?: RequestInit,
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const response = await fetchImpl(path, init);
  await ensureOk(response);
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export async function requestBlob(
  path: string,
  init?: RequestInit,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const response = await fetchImpl(path, init);
  await ensureOk(response);
  return response;
}
