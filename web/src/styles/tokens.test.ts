import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('design tokens and base layer', () => {
  const tokens = readFileSync(join(process.cwd(), 'src', 'styles', 'tokens.css'), 'utf8');
  const base = readFileSync(join(process.cwd(), 'src', 'styles', 'base.css'), 'utf8');
  const main = readFileSync(join(process.cwd(), 'src', 'main.tsx'), 'utf8');

  it('defines Daylight defaults and Evening/Stage dark overrides', () => {
    expect(tokens).toContain('--ds-canvas: #f7f4ef');
    expect(tokens).toContain('--ds-surface: #ffffff');
    expect(tokens).toContain('--ds-accent: #d9553f');
    expect(tokens).toContain('--ds-trust: #2f6f5e');
    expect(tokens).toContain("[data-theme='evening']");
    expect(tokens).toContain('--ds-canvas: #161513');
    expect(tokens).toContain('--ds-sidebar-width: 250px');
    expect(tokens).toContain('--ds-motion-fast: 160ms');
  });

  it('imports tokens and base before the legacy stylesheet', () => {
    const tokensIndex = main.indexOf("./styles/tokens.css");
    const baseIndex = main.indexOf('./styles/base.css');
    const legacyIndex = main.indexOf('./styles.css');
    expect(tokensIndex).toBeGreaterThan(-1);
    expect(baseIndex).toBeGreaterThan(tokensIndex);
    expect(legacyIndex).toBeGreaterThan(baseIndex);
  });

  it('base layer includes reset, focus, reduced motion, calm guards and sr-only', () => {
    expect(base).toContain('box-sizing: border-box');
    expect(base).toContain(':focus-visible');
    expect(base).toContain('prefers-reduced-motion');
    expect(base).toContain("[data-calm='true']");
    expect(base).toContain('.ui-sr-only');
  });
});
