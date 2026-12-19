import { describe, expect, it, vi } from 'vitest';
import { ApiError, isAbortError, jsonBody, request, requestBlob } from './http';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('api/http', () => {
  it('builds JSON request bodies with merged headers', () => {
    const init = jsonBody({ name: 'Vera' }, { headers: { 'X-Test': '1' } });
    const headers = new Headers(init.headers);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('X-Test')).toBe('1');
    expect(init.body).toBe(JSON.stringify({ name: 'Vera' }));
  });

  it('parses JSON responses and handles 204', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ ok: true }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(request<{ ok: boolean }>('/api/meta', undefined, fetchImpl)).resolves.toEqual({
      ok: true,
    });
    await expect(request<void>('/api/empty', undefined, fetchImpl)).resolves.toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('normalizes JSON errors into ApiError and falls back for non-JSON errors', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ detail: 'Renderer offline' }, 503))
      .mockResolvedValueOnce(new Response('bad gateway', { status: 502 }));
    await expect(request('/api/one', undefined, fetchImpl)).rejects.toMatchObject({
      name: 'ApiError',
      message: 'Renderer offline',
      status: 503,
      detail: 'Renderer offline',
    });
    await expect(request('/api/two', undefined, fetchImpl)).rejects.toMatchObject({
      name: 'ApiError',
      message: 'Request failed (502)',
      status: 502,
    });
  });

  it('forwards AbortSignal and propagates AbortError', async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn<typeof fetch>((input, init) => {
      expect(input).toBe('/api/slow');
      expect(init?.signal).toBe(controller.signal);
      return Promise.reject(new DOMException('The operation was aborted', 'AbortError'));
    });
    await expect(
      request('/api/slow', { signal: controller.signal }, fetchImpl),
    ).rejects.toSatisfy(isAbortError);
  });

  it('returns the raw response for blob downloads and surfaces ApiError', async () => {
    const okResponse = new Response('zip-bytes', { status: 200 });
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(okResponse)
      .mockResolvedValueOnce(jsonResponse({ detail: 'Missing export' }, 404));
    const response = await requestBlob('/api/export', undefined, fetchImpl);
    expect(await response.text()).toBe('zip-bytes');
    await expect(requestBlob('/api/export', undefined, fetchImpl)).rejects.toBeInstanceOf(ApiError);
  });
});
