import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test/render';
import { WelcomePanel } from './WelcomePanel';

describe('WelcomePanel', () => {
  it('offers four built paths, trust details and skip', async () => {
    const onChoose = vi.fn();
    const onSkip = vi.fn();
    const { user } = renderWithProviders(<WelcomePanel onChoose={onChoose} onSkip={onSkip} />);

    expect(
      screen.getByRole('heading', { name: 'What should your persona help you do first?' }),
    ).toBeInTheDocument();
    for (const action of ['Start a practice', 'Create a clip', 'Ask a question', 'Start chatting']) {
      expect(screen.getByText(new RegExp(action))).toBeInTheDocument();
    }
    expect(screen.queryByText(/Memoir/)).not.toBeInTheDocument();

    const details = screen.getByText('How your data works').closest('details');
    expect(details).not.toHaveAttribute('open');
    await user.click(screen.getByText('How your data works'));
    expect(details).toHaveAttribute('open');
    expect(screen.getByText(/microphone is optional/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Ask your own documents/i }));
    expect(onChoose).toHaveBeenCalledWith('ask');

    await user.click(screen.getByRole('button', { name: 'Skip for now' }));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });
});
