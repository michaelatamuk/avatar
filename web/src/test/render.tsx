import { render, type RenderOptions, type RenderResult } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';

export interface RenderWithProvidersResult extends RenderResult {
  user: ReturnType<typeof userEvent.setup>;
}

/**
 * Single render entry point for component tests. Provider wrappers can be added here
 * once routing/state contexts exist without touching every test.
 */
export function renderWithProviders(
  ui: ReactElement,
  options?: RenderOptions,
): RenderWithProvidersResult {
  const user = userEvent.setup();
  const result = render(ui, options);
  return { ...result, user };
}
