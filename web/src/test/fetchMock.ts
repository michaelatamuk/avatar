import { vi } from 'vitest';

export interface MockRoute {
  method?: string;
  path: string | RegExp;
  status?: number;
  body?: unknown | ((request: RecordedRequest) => unknown);
  text?: string | ((request: RecordedRequest) => string);
  contentType?: string;
}

export interface RecordedRequest {
  url: string;
  method: string;
  body: BodyInit | null | undefined;
}

export interface FetchMock {
  calls: RecordedRequest[];
  restore: () => void;
}

/**
 * Installs a deterministic `fetch` mock. Routes are matched in order.
 * Unmatched requests return 404 with a helpful detail so tests fail loudly.
 */
export function installFetchMock(routes: MockRoute[]): FetchMock {
  const original = globalThis.fetch;
  const calls: RecordedRequest[] = [];

  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const parsed = new URL(rawUrl, 'http://localhost');
    const path = `${parsed.pathname}${parsed.search}`;
    const method = (init?.method ?? 'GET').toUpperCase();
    const request: RecordedRequest = { url: path, method, body: init?.body };
    calls.push(request);

    const route = routes.find((candidate) => {
      const routeMethod = (candidate.method ?? 'GET').toUpperCase();
      if (routeMethod !== method) return false;
      if (candidate.path instanceof RegExp) return candidate.path.test(parsed.pathname);
      return candidate.path === parsed.pathname || candidate.path === path;
    });

    if (!route) {
      return new Response(JSON.stringify({ detail: `No mock route for ${method} ${path}` }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const status = route.status ?? 200;
    if (route.text !== undefined) {
      const text =
        typeof route.text === 'function' ? route.text(request) : route.text;
      return new Response(text, {
        status,
        headers: { 'Content-Type': route.contentType ?? 'text/plain; charset=utf-8' },
      });
    }
    const payload =
      typeof route.body === 'function'
        ? (route.body as (request: RecordedRequest) => unknown)(request)
        : route.body;
    const responseBody = payload === undefined ? null : JSON.stringify(payload);
    return new Response(responseBody, {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  globalThis.fetch = mock as unknown as typeof fetch;
  return {
    calls,
    restore: () => {
      globalThis.fetch = original;
      vi.restoreAllMocks();
    },
  };
}
