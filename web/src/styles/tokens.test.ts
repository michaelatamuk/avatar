import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('design tokens and base layer', () => {
  const tokens = readFileSync(join(process.cwd(), 'src', 'styles', 'tokens.css'), 'utf8');
  const base = readFileSync(join(process.cwd(), 'src', 'styles', 'base.css'), 'utf8');
  const creative = readFileSync(join(process.cwd(), 'src', 'styles', 'creative.css'), 'utf8');
  const main = readFileSync(join(process.cwd(), 'src', 'main.tsx'), 'utf8');

  it('defines The Living Stage defaults and an optional Daylight palette', () => {
    expect(tokens).toContain('--ds-canvas: #0b0912');
    expect(tokens).toContain('--ds-surface: #15111f');
    expect(tokens).toContain('--ds-accent: #ff5d8f');
    expect(tokens).toContain('--ds-trust: #8fe3c8');
    expect(tokens).toContain("[data-theme='daylight']");
    expect(tokens).toContain('--ds-canvas: #f7f4ef');
    expect(tokens).toContain('--ds-sidebar-width: 264px');
    expect(tokens).toContain('--ds-motion-fast: 160ms');
  });

  it('imports tokens and base before the legacy stylesheet and creative layer last', () => {
    const tokensIndex = main.indexOf('./styles/tokens.css');
    const baseIndex = main.indexOf('./styles/base.css');
    const legacyIndex = main.indexOf('./styles.css');
    const creativeIndex = main.indexOf('./styles/creative.css');
    expect(tokensIndex).toBeGreaterThan(-1);
    expect(baseIndex).toBeGreaterThan(tokensIndex);
    expect(legacyIndex).toBeGreaterThan(baseIndex);
    expect(creativeIndex).toBeGreaterThan(legacyIndex);
    expect(creative).toContain('.stage-presence');
    expect(creative).toContain('.home-hero');
    expect(creative).toContain('.practice-mic-orb');
  });

  it('base layer includes reset, focus, reduced motion, calm guards and sr-only', () => {
    expect(base).toContain('box-sizing: border-box');
    expect(base).toContain(':focus-visible');
    expect(base).toContain('prefers-reduced-motion');
    expect(base).toContain("[data-calm='true']");
    expect(base).toContain('.ui-sr-only');
  });
});
