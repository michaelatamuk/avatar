import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test/render';
import { Icon } from './Icon';

describe('Icon', () => {
  it('renders decorative icons hidden from assistive tech and titled icons labelled', () => {
    const { rerender } = renderWithProviders(<Icon name="close" />);
    const decorative = document.querySelector('svg.icon');
    expect(decorative).toHaveAttribute('aria-hidden', 'true');
    expect(decorative).not.toHaveAttribute('role');

    rerender(<Icon name="send" title="Send" size={20} />);
    expect(screen.getByRole('img', { name: 'Send' })).toBeInTheDocument();
    expect(document.querySelector('svg.icon')).toHaveAttribute('width', '20');
  });
});
