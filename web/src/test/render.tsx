import { render, type RenderOptions, type RenderResult } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';

export interface RenderWithProvidersResult extends RenderResult {
  user: ReturnType<typeof userEvent.setup>;
}

/**
 * Single render entry point for component tests. Provider wrappers can be added here
 * once routing/state contexts exist without touching every test.
 */
export function renderWithProviders(
  ui: ReactElement,
  options?: RenderOptions & { route?: string },
): RenderWithProvidersResult {
  const user = userEvent.setup();
  const { route = '/', ...renderOptions } = options ?? {};
  const result = render(<MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>, renderOptions);
  return { ...result, user };
}
