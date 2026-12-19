import { describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '../test/render';
import { Sheet, useIsMobile, useMediaQuery } from './Sheet';

function MobileProbe() {
  const mobile = useIsMobile();
  const wide = useMediaQuery('(min-width: 1000px)');
  return <span>{mobile ? 'mobile' : 'desktop'}:{wide ? 'wide' : 'narrow'}</span>;
}

describe('media queries and Sheet', () => {
  it('tracks matchMedia changes', async () => {
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    const media = (query: string) => ({
      matches: query.includes('max-width'),
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
        listeners.add(listener);
      },
      removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
        listeners.delete(listener);
      },
      dispatchEvent: () => false,
    });
    const original = window.matchMedia;
    window.matchMedia = media as unknown as typeof window.matchMedia;
    try {
      renderWithProviders(<MobileProbe />);
      expect(screen.getByText('mobile:narrow')).toBeInTheDocument();
      act(() => {
        listeners.forEach((listener) =>
          listener({ matches: true, media: '(min-width: 1000px)' } as MediaQueryListEvent),
        );
      });
      await waitFor(() => expect(screen.getByText('mobile:wide')).toBeInTheDocument());
    } finally {
      window.matchMedia = original;
      listeners.clear();
    }
  });

  it('renders a focus-managed sheet and closes on Escape', async () => {
    const onClose = vi.fn();
    const { user } = renderWithProviders(
      <Sheet titleId="sheet-title" onClose={onClose} side="right">
        <h2 id="sheet-title">Documents</h2>
        <button type="button">Upload</button>
      </Sheet>,
    );
    expect(screen.getByRole('dialog', { name: 'Documents' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
