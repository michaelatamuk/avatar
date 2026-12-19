import { describe, expect, it } from 'vitest';
import { providerStatusLabel, providerStatusTitle } from './providerLabel';

describe('providerStatusLabel', () => {
  it('labels the demo model plainly', () => {
    const provider = {
      llm_provider: 'mock',
      llm_model: 'mock',
      llm_configured: false,
      mock: true,
    };
    expect(providerStatusLabel(provider)).toBe('Demo model');
    expect(providerStatusTitle(provider)).toBe('Demo model — replies are simulated.');
  });

  it('never shows a raw provider identifier to the user', () => {
    const provider = {
      llm_provider: 'openai-compatible',
      llm_model: 'gpt-4o-mini',
      llm_configured: true,
      mock: false,
    };
    const label = providerStatusLabel(provider);
    const title = providerStatusTitle(provider);
    expect(label).toBe('Model connected');
    expect(title).toContain('gpt-4o-mini');
    expect(`${label} ${title}`.toLowerCase()).not.toContain('openai-compatible');
  });
});
