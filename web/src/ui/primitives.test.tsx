import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test/render';
import {
  Avatar,
  Badge,
  Button,
  Callout,
  Card,
  EmptyState,
  Field,
  IconButton,
  ProgressBar,
  Spinner,
  Stepper,
  Tabs,
} from './primitives';

describe('UI primitives', () => {
  it('renders buttons, icon button, card, badge and spinner with accessible semantics', async () => {
    const onClick = vi.fn();
    const { user } = renderWithProviders(
      <div>
        <Card aria-label="Example card">
          <Badge tone="success">Ready</Badge>
          <Button onClick={onClick}>Start</Button>
          <Button variant="secondary" loading>
            Saving
          </Button>
          <IconButton icon="close" label="Close dialog" />
          <Spinner label="Indexing…" />
        </Card>
      </div>,
    );
    expect(screen.getByRole('region', { name: 'Example card' })).toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Saving' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Saving' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Close dialog' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Indexing…');
  });

  it('supports keyboard tabs and stepper state', async () => {
    function TabDemo() {
      const [active, setActive] = useState('today');
      return (
        <Tabs
          label="Library"
          activeId={active}
          onChange={setActive}
          items={[
            { id: 'today', label: 'Today' },
            { id: 'earlier', label: 'Earlier' },
          ]}
        />
      );
    }
    const { user } = renderWithProviders(
      <div>
        <TabDemo />
        <Stepper
          currentId="presenter"
          completedIds={['script']}
          steps={[
            { id: 'script', label: 'Script' },
            { id: 'presenter', label: 'Presenter' },
            { id: 'render', label: 'Render' },
          ]}
        />
      </div>,
    );
    const today = screen.getByRole('tab', { name: 'Today' });
    expect(today).toHaveAttribute('aria-selected', 'true');
    today.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Earlier' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Earlier' })).toHaveFocus();
    expect(screen.getByText('Presenter').closest('li')).toHaveAttribute('aria-current', 'step');
  });

  it('renders field, callout, empty state, avatar and progress bar', () => {
    renderWithProviders(
      <div>
        <Field label="Name" htmlFor="name" hint="Shown on your persona card" error={null}>
          <input id="name" />
        </Field>
        <Field label="Email" htmlFor="email" error="Enter a valid email">
          <input id="email" />
        </Field>
        <Callout tone="danger" title="Heads up">
          Something went wrong.
        </Callout>
        <EmptyState title="Nothing here yet" description="Make your first clip." action={<Button>New clip</Button>} />
        <Avatar name="Vera" />
        <Avatar name="Lyra" src="/favicon.svg" />
        <ProgressBar value={3} max={5} label="Plan" />
      </div>,
    );
    expect(screen.getByLabelText('Name').parentElement).toHaveAttribute(
      'aria-describedby',
      'name-hint',
    );
    expect(screen.getByLabelText('Email').parentElement).toHaveAttribute(
      'aria-describedby',
      'email-error',
    );
    const alerts = screen.getAllByRole('alert');
    expect(alerts.some((alert) => alert.textContent?.includes('Something went wrong.'))).toBe(true);
    expect(alerts.some((alert) => alert.textContent?.includes('Enter a valid email'))).toBe(true);
    expect(screen.getByRole('heading', { name: 'Nothing here yet' })).toBeInTheDocument();
    expect(screen.getByText('V')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Lyra' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Plan' })).toHaveAttribute('aria-valuenow', '3');
  });
});
