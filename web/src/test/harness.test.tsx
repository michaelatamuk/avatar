import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { installFetchMock } from './fetchMock';
import { makeMeta, makePersona } from './fixtures';
import { renderWithProviders } from './render';

describe('test harness', () => {
  it('renders a component through renderWithProviders', () => {
    const { user } = renderWithProviders(<button type="button">Click me</button>);
    expect(screen.getByRole('button', { name: 'Click me' })).toBeInTheDocument();
    return user.click(screen.getByRole('button', { name: 'Click me' }));
  });

  it('serves and records mocked API requests', async () => {
    const fetchMock = installFetchMock([
      { path: '/api/meta', body: makeMeta() },
      { method: 'POST', path: '/api/personas', body: makePersona({ id: 'persona-new' }) },
    ]);
    try {
      const meta = await (await fetch('/api/meta')).json();
      expect(meta.provider.mock).toBe(true);
      const created = await (
        await fetch('/api/personas', { method: 'POST', body: JSON.stringify({ name: 'Vera' }) })
      ).json();
      expect(created.id).toBe('persona-new');
      expect(fetchMock.calls.map((call) => `${call.method} ${call.url}`)).toEqual([
        'GET /api/meta',
        'POST /api/personas',
      ]);
    } finally {
      fetchMock.restore();
    }
  });

  it('returns a loud 404 for unmatched routes and restores fetch', async () => {
    const fetchMock = installFetchMock([]);
    try {
      const response = await fetch('/api/missing');
      expect(response.status).toBe(404);
    } finally {
      fetchMock.restore();
    }
    expect(globalThis.fetch).not.toBe(fetchMock);
  });
});
