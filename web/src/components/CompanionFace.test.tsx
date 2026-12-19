import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { CompanionFace, companionLook } from './CompanionFace';

describe('CompanionFace', () => {
  it('gives different personas distinct looks, accessories and monograms', () => {
    const names = ['Nova', 'Vera', 'Lyra', 'Atlas', 'Milo'];
    const looks = names.map((name) => companionLook(name));
    expect(new Set(looks.map((look) => look.id)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(looks.map((look) => look.accessory)).size).toBeGreaterThanOrEqual(2);
    const { container } = render(<CompanionFace name="Nova" />);
    const svg = container.querySelector('svg.companion-face');
    expect(svg).toHaveAttribute('data-look', companionLook('Nova').id);
    expect(svg).toHaveAttribute('data-accessory', companionLook('Nova').accessory);
    expect(container.textContent).toContain('N');
  });

  it('renders a monogram for one-word and multi-word names and keeps the accessible label', () => {
    const { container, rerender } = render(<CompanionFace name="Maya Chen" />);
    expect(container.querySelector('svg')).toHaveAttribute(
      'aria-label',
      'Illustrated companion face for Maya Chen',
    );
    expect(container.textContent).toContain('MC');
    rerender(<CompanionFace name="" />);
    expect(container.textContent).toContain('A');
  });
});
