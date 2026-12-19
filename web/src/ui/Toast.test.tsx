import { describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '../test/render';
import { ToastProvider, useToast } from './Toast';
import { useAsyncAction } from './useAsyncAction';

function ToastDemo() {
  const { showToast } = useToast();
  return (
    <button type="button" onClick={() => showToast('Clip exported', 'success')}>
      Notify
    </button>
  );
}

function AsyncDemo({ action }: { action: () => Promise<string> }) {
  const { run, loading, error } = useAsyncAction(action);
  return (
    <div>
      <button type="button" onClick={() => void run()}>
        Run action
      </button>
      {loading && <span>Working…</span>}
      {error && <span role="alert">{error}</span>}
    </div>
  );
}

describe('ToastProvider and useAsyncAction', () => {
  it('shows and dismisses a toast through the provider', async () => {
    const { user } = renderWithProviders(
      <ToastProvider>
        <ToastDemo />
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Notify' }));
    expect(screen.getByRole('status')).toHaveTextContent('Clip exported');
    await user.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(screen.queryByText('Clip exported')).not.toBeInTheDocument();
  });

  it('throws a clear error when useToast is used outside the provider', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(() => renderWithProviders(<ToastDemo />)).toThrow(
        'useToast must be used inside ToastProvider',
      );
    } finally {
      consoleError.mockRestore();
    }
  });

  it('tracks loading, success and error states for async actions', async () => {
    const deferred: { resolve?: (value: string) => void } = {};
    const success = () =>
      new Promise<string>((resolve) => {
        deferred.resolve = resolve;
      });
    const { user, rerender } = renderWithProviders(<AsyncDemo action={success} />);
    await user.click(screen.getByRole('button', { name: 'Run action' }));
    expect(screen.getByText('Working…')).toBeInTheDocument();
    deferred.resolve?.('done');
    await waitFor(() => expect(screen.queryByText('Working…')).not.toBeInTheDocument());

    rerender(
      <ToastProvider>
        <AsyncDemo action={() => Promise.reject(new Error('Renderer offline'))} />
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Run action' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Renderer offline');
  });
});
