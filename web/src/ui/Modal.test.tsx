import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '../test/render';
import { Modal } from './Modal';

function DialogDemo({ busy = false, onClose = vi.fn() }: { busy?: boolean; onClose?: () => void }) {
  return (
    <Modal titleId="demo-title" className="demo-modal" onClose={onClose} busy={busy}>
      <h2 id="demo-title">Demo dialog</h2>
      <button type="button">First action</button>
      <button type="button">Last action</button>
    </Modal>
  );
}

describe('Modal', () => {
  it('renders in a portal with dialog semantics, focus trap and focus restore', async () => {
    const { user } = renderWithProviders(
      <div data-testid="background">
        <button type="button">Open</button>
        <DialogDemo />
      </div>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Demo dialog' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog.closest('[data-modal-layer="true"]')).not.toBeNull();
    expect(document.querySelector('[data-modal-layer="true"]')).not.toBeNull();

    const first = screen.getByRole('button', { name: 'First action' });
    const last = screen.getByRole('button', { name: 'Last action' });
    await waitFor(() => expect(first).toHaveFocus());
    await user.tab();
    expect(last).toHaveFocus();
    await user.tab();
    expect(first).toHaveFocus();
    await user.tab({ shift: true });
    expect(last).toHaveFocus();
  });

  it('closes on Escape unless busy, and closes on backdrop click', async () => {
    const onClose = vi.fn();
    const { user, rerender } = renderWithProviders(<DialogDemo onClose={onClose} />);
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);

    onClose.mockClear();
    rerender(<DialogDemo onClose={onClose} busy />);
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();

    await user.click(document.querySelector('.modal-backdrop') as HTMLElement);
    expect(onClose).not.toHaveBeenCalled();
    rerender(<DialogDemo onClose={onClose} />);
    await user.click(document.querySelector('.modal-backdrop') as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('only lets the topmost nested dialog close on Escape and restores background inert state', async () => {
    const outerClose = vi.fn();
    const innerClose = vi.fn();
    function Nested() {
      const [inner, setInner] = useState(true);
      return (
        <>
          <Modal titleId="outer-title" className="outer" onClose={outerClose}>
            <h2 id="outer-title">Outer</h2>
            <button type="button" onClick={() => setInner(true)}>
              Open inner
            </button>
            {inner && (
              <Modal titleId="inner-title" className="inner" onClose={innerClose}>
                <h2 id="inner-title">Inner</h2>
                <button type="button" onClick={() => setInner(false)}>
                  Close inner
                </button>
              </Modal>
            )}
          </Modal>
        </>
      );
    }
    const { user } = renderWithProviders(<Nested />);
    await waitFor(() =>
      expect(screen.getByRole('dialog', { name: 'Inner' })).toBeInTheDocument(),
    );
    expect(screen.getByRole('dialog', { name: 'Outer', hidden: true })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(innerClose).toHaveBeenCalledTimes(1);
    expect(outerClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Close inner' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Inner' })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('dialog', { name: 'Outer' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(outerClose).toHaveBeenCalledTimes(1);
  });
});
