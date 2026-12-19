import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test/render';
import { DemoBanner } from './DemoBanner';

describe('DemoBanner', () => {
  it('explains that replies are simulated and offers setup details', async () => {
    const { user } = renderWithProviders(<DemoBanner />);
    expect(screen.getByLabelText('Demo model')).toBeInTheDocument();
    expect(screen.getByText(/replies are simulated/i)).toBeInTheDocument();
    const details = screen.getByText('How to connect a real model').closest('details');
    expect(details).not.toHaveAttribute('open');

    await user.click(screen.getByText('How to connect a real model'));
    expect(details).toHaveAttribute('open');
    expect(screen.getByText(/AVATAR_LLM_MODEL/)).toBeInTheDocument();
  });
});
