import type { Meta } from './types';

/**
 * Human-facing model status. Raw provider identifiers are implementation details:
 * most people only need to know whether replies are simulated or come from a configured model.
 */
export function providerStatusLabel(provider: Meta['provider'] | null | undefined): string {
  if (!provider || provider.mock) return 'Demo model';
  return 'Model connected';
}

export function providerStatusTitle(provider: Meta['provider'] | null | undefined): string {
  if (!provider || provider.mock) return 'Demo model — replies are simulated.';
  const model = provider.llm_model?.trim();
  return `Replies come from the model endpoint configured on this server${
    model ? ` (${model})` : ''
  }. Prompts are sent only to that endpoint.`;
}
