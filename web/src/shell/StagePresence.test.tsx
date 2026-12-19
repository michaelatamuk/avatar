import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test/render';
import { StagePresence } from './StagePresence';

describe('StagePresence', () => {
  it('shows the persona name as a heading, role and kicker with an illustrated emblem', () => {
    renderWithProviders(
      <StagePresence name="Nova" roleLabel="Companion" mode="companion" size="panel" state="listening" />,
    );
    expect(screen.getByRole('heading', { name: 'Nova' })).toBeInTheDocument();
    expect(screen.getByText('Companion')).toBeInTheDocument();
    expect(screen.getByText('In the studio')).toBeInTheDocument();
    expect(screen.getByLabelText('Illustrated companion face for Nova')).toBeInTheDocument();
  });

  it('uses the emblemed stage for non-companion personas and keeps the state class', () => {
    const { container } = renderWithProviders(
      <StagePresence
        name="Vera"
        roleLabel="Speaking coach"
        mode="coach"
        size="stage"
        state="listening"
        kicker="On stage with you"
      />,
    );
    const root = container.querySelector('.stage-presence');
    expect(root).toHaveClass('stage-presence-stage');
    expect(root).toHaveClass('is-listening');
    expect(root).toHaveClass('tone-coach');
    expect(container.querySelector('.stage-presence-emblem')).not.toBeNull();
    expect(screen.getByText('On stage with you')).toBeInTheDocument();
  });

  it('renders a portrait image when a photo is present', () => {
    renderWithProviders(
      <StagePresence
        name="Lyra"
        roleLabel="Presenter"
        mode="presenter"
        photoUrl="/favicon.svg"
        size="mini"
      />,
    );
    expect(screen.getByRole('img', { name: 'Lyra portrait' })).toHaveAttribute('src', '/favicon.svg');
  });
});
