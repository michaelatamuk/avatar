import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test/render';
import { OverflowMenu, type OverflowMenuGroup } from './OverflowMenu';

function makeGroups(onNotes = vi.fn(), onAudit = vi.fn()): OverflowMenuGroup[] {
  return [
    {
      id: 'tools',
      label: 'Tools & records',
      items: [
        { id: 'notes', label: 'Notes', onSelect: onNotes },
        { id: 'audit', label: 'Audit', onSelect: onAudit, disabled: true },
        { id: 'tasks', label: 'Tasks', onSelect: vi.fn() },
      ],
    },
    {
      id: 'help',
      label: 'Help',
      items: [{ id: 'tour', label: 'Replay tour', onSelect: vi.fn() }],
    },
  ];
}

describe('OverflowMenu', () => {
  it('opens on click, exposes the menu role and selects an item', async () => {
    const onNotes = vi.fn();
    const { user } = renderWithProviders(
      <OverflowMenu label="Studio menu" groups={makeGroups(onNotes)} />,
    );
    const trigger = screen.getByRole('button', { name: 'Studio menu' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menu', { name: 'Studio menu' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Audit' })).toBeDisabled();

    await user.click(screen.getByRole('menuitem', { name: 'Notes' }));
    expect(onNotes).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('supports keyboard navigation, skips disabled items and restores focus on Escape', async () => {
    const onAudit = vi.fn();
    const { user } = renderWithProviders(
      <OverflowMenu label="Studio menu" groups={makeGroups(vi.fn(), onAudit)} />,
    );
    const trigger = screen.getByRole('button', { name: 'Studio menu' });
    trigger.focus();
    await user.keyboard('{ArrowDown}');

    const notes = screen.getByRole('menuitem', { name: 'Notes' });
    const tasks = screen.getByRole('menuitem', { name: 'Tasks' });
    const tour = screen.getByRole('menuitem', { name: 'Replay tour' });
    expect(notes).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(tasks).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(tour).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(tasks).toHaveFocus();
    await user.keyboard('{Home}');
    expect(notes).toHaveFocus();
    await user.keyboard('{End}');
    expect(tour).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(onAudit).not.toHaveBeenCalled();
  });

  it('closes when clicking outside', async () => {
    const { user } = renderWithProviders(
      <div>
        <button type="button">Outside</button>
        <OverflowMenu label="Studio menu" groups={makeGroups()} />
      </div>,
    );
    await user.click(screen.getByRole('button', { name: 'Studio menu' }));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
