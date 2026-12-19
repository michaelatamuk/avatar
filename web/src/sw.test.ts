import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('service worker navigation contract', () => {
  const sw = readFileSync(join(process.cwd(), 'public', 'sw.js'), 'utf8');

  it('serves the app shell for navigate requests and falls back to cached index', () => {
    expect(sw).toContain("request.mode === 'navigate'");
    expect(sw).toContain('fetch(request)');
    expect(sw).toMatch(/match\('\/index\.html'\)/);
    expect(sw).toMatch(/match\('\/'\)/);
    expect(sw).toContain('avatar-shell-v2');
  });

  it('never caches API responses', () => {
    expect(sw).toContain("url.pathname.startsWith('/api/')");
    expect(sw).toMatch(/startsWith\('\/api\/'\)\)\s*return;/);
  });
});
