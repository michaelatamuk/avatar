import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test/render';
import { ApprovalCard, approvalIntent } from './ApprovalCard';
import type { PendingAction } from '../types';

const action: PendingAction = {
  tool_name: 'save_note',
  summary: 'Save a note to your studio.',
  interrupt_kind: 'confirm',
  risk: 'confirm',
  expires_at: '2026-01-15T10:05:00Z',
  arguments: { note: 'Buy milk' },
  editable_fields: ['note'],
};

describe('ApprovalCard', () => {
  it('shows a plain intent title, summary first and never approves without a click', async () => {
    const onApprove = vi.fn();
    const onDecline = vi.fn();
    const { user } = renderWithProviders(
      <ApprovalCard action={action} onApprove={onApprove} onDecline={onDecline} />,
    );
    expect(screen.getByText('Save a note: Buy milk')).toBeInTheDocument();
    expect(screen.getByText('Save a note to your studio.')).toBeInTheDocument();
    expect(
      screen.getByText('Approvals happen on this screen - never by voice or automatically.'),
    ).toBeInTheDocument();
    expect(onApprove).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Approve once' })).toBeInTheDocument();
    expect(screen.getByText('Details')).toBeInTheDocument();
    expect(screen.getByText('save_note')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Approve once' }));
    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(onApprove).toHaveBeenCalledWith(undefined);

    await user.click(screen.getByRole('button', { name: 'Decline' }));
    expect(onDecline).toHaveBeenCalledTimes(1);
  });

  it('lets the user edit supported arguments before approving', async () => {
    const onApprove = vi.fn();
    const { user } = renderWithProviders(
      <ApprovalCard action={action} onApprove={onApprove} onDecline={vi.fn()} />,
    );
    const field = screen.getByLabelText('Note to save (editable before approving)');
    await user.clear(field);
    await user.type(field, 'Buy oat milk');
    await user.click(screen.getByRole('button', { name: 'Approve once' }));
    expect(onApprove).toHaveBeenCalledWith({ note: 'Buy oat milk' });

    await user.clear(field);
    await user.click(screen.getByRole('button', { name: 'Approve once' }));
    expect(screen.getByText('Note text cannot be empty. Edit it or decline.')).toBeInTheDocument();
    expect(onApprove).toHaveBeenCalledTimes(1);
  });

  it('maps tool names to plain sentences', () => {
    expect(approvalIntent({ ...action, tool_name: 'delete_note', arguments: { file: 'x.md' } })).toBe(
      'Delete a note',
    );
    expect(approvalIntent({ ...action, tool_name: 'custom_tool', arguments: {} })).toBe('Custom tool');
  });
});
