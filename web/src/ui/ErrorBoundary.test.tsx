import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test/render';
import { ErrorBoundary } from './ErrorBoundary';

function Boom(): never {
  throw new Error('boom');
}

describe('ErrorBoundary', () => {
  it('shows a local fallback instead of blanking the shell', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      renderWithProviders(
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>,
      );
      expect(screen.getByRole('alert')).toHaveTextContent('This view ran into a problem.');
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    } finally {
      spy.mockRestore();
    }
  });
});
