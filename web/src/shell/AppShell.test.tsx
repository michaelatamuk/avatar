import { describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import { makeConversation, makePersona } from '../test/fixtures';
import { renderWithProviders } from '../test/render';
import { AppShell, titleForPath } from './AppShell';

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname}</output>;
}

const personas = [
  makePersona({ id: 'persona-vera', name: 'Vera', mode: 'coach', tagline: 'Speaking coach' }),
  makePersona({ id: 'persona-nova', name: 'Nova', mode: 'companion', tagline: 'Companion' }),
];

describe('AppShell, Sidebar and MobileTopBar', () => {
  it('marks active routes and builds the sidebar cast and create menu', async () => {
    const onCreate = vi.fn();
    const onSelectPersona = vi.fn();
    const { user } = renderWithProviders(
      <AppShell
        personas={personas}
        activePersonaId="persona-vera"
        onSelectPersona={onSelectPersona}
        onCreate={onCreate}
        contextLabel="On this device"
      >
        <LocationProbe />
      </AppShell>,
      { route: '/studios' },
    );
    const nav = screen.getByRole('navigation', { name: 'Primary' });
    expect(nav.querySelector('a[href="/studios"]')).toHaveClass('is-active');
    expect(nav.querySelector('a[href="/home"]')).not.toHaveClass('is-active');
    expect(nav.querySelector('a[href="/apps"]')).toHaveTextContent('Apps');
    expect(nav.querySelector('a[href="/imagine"]')).toBeNull();
    const quick = screen.getByRole('navigation', { name: 'Quick apps' });
    expect(quick.querySelector('a[href="/imagine"]')).toHaveTextContent('Imagine');
    expect(quick.querySelector('a[href="/present/quick"]')).toHaveTextContent('Photo Clip');
    expect(quick.querySelector('a[href="/talk"]')).toHaveTextContent('Talk & Play');
    expect(quick.querySelector('a[href="/present"]')).toHaveTextContent('Present');
    expect(screen.getByText('Speaking coach')).toBeInTheDocument();
    expect(screen.getByText('On this device')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Vera · Speaking coach' }));
    expect(onSelectPersona).toHaveBeenCalledWith('persona-vera');

    await user.click(screen.getByRole('button', { name: 'Create new' }));
    await user.click(screen.getByRole('menuitem', { name: 'New clip' }));
    expect(onCreate).toHaveBeenCalledWith('clip');

    await user.click(screen.getByRole('button', { name: 'Create new' }));
    await user.click(screen.getByRole('menuitem', { name: 'Imagine a picture' }));
    expect(onCreate).toHaveBeenCalledWith('imagine');

    await user.click(screen.getByRole('button', { name: 'Create new' }));
    await user.click(screen.getByRole('menuitem', { name: 'Animate a photo' }));
    expect(onCreate).toHaveBeenCalledWith('animate');

    await user.click(screen.getByRole('button', { name: 'Create new' }));
    await user.click(screen.getByRole('menuitem', { name: 'Look at a photo' }));
    expect(onCreate).toHaveBeenCalledWith('look');

    await user.click(screen.getByRole('button', { name: 'Create new' }));
    await user.click(screen.getByRole('menuitem', { name: 'Sing a song' }));
    expect(onCreate).toHaveBeenCalledWith('sing');
  });

  it('marks the Apps hub active for apps that are not pinned to the sidebar', () => {
    renderWithProviders(
      <AppShell personas={personas}>
        <LocationProbe />
      </AppShell>,
      { route: '/animate' },
    );
    const nav = screen.getByRole('navigation', { name: 'Primary' });
    expect(nav.querySelector('a[href="/apps"]')).toHaveClass('is-active');
    expect(nav.querySelector('a[href="/home"]')).not.toHaveClass('is-active');
    expect(
      screen.getByRole('navigation', { name: 'Quick apps' }).querySelector('a[href="/animate"]'),
    ).toBeNull();
  });

  it('keeps the mobile bottom nav compact with a search button', async () => {
    const { user } = renderWithProviders(
      <AppShell personas={personas}>
        <LocationProbe />
      </AppShell>,
      { route: '/apps' },
    );
    const mobileNav = screen.getByRole('navigation', { name: 'Primary mobile navigation' });
    const labels = Array.from(mobileNav.querySelectorAll('a, button')).map((node) =>
      (node.textContent ?? '').trim(),
    );
    expect(labels).toEqual(['Home', 'Apps', 'Studios', 'Other tools', 'Search']);
    await user.click(within(mobileNav).getByRole('button', { name: 'Search' }));
    expect(await screen.findByRole('dialog', { name: 'Command palette' })).toBeInTheDocument();
  });

  it('shows a mobile persona and chats sheet with settings access', async () => {
    const onOpenConversation = vi.fn();
    const { user } = renderWithProviders(
      <AppShell
        personas={personas}
        activePersonaId="persona-nova"
        conversations={[makeConversation({ id: 'c1', title: 'Morning check-in' })]}
        onOpenConversation={onOpenConversation}
      >
        <LocationProbe />
      </AppShell>,
      { route: '/ask' },
    );
    const switcher = screen.getByRole('button', {
      name: 'Switch persona and chats, current Nova · Companion',
    });
    await user.click(switcher);
    const sheet = await screen.findByRole('dialog', { name: 'Personas, chats and settings' });
    expect(sheet).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Morning check-in/ }));
    expect(onOpenConversation).toHaveBeenCalledWith('c1');

    await user.click(
      screen.getByRole('button', { name: 'Switch persona and chats, current Nova · Companion' }),
    );
    const settingsLink = screen.getByRole('link', { name: 'Settings' });
    expect(settingsLink).toHaveAttribute('href', '/settings');
  });

  it('resolves contextual titles for app paths', () => {
    expect(titleForPath('/')).toBe('Home');
    expect(titleForPath('/apps')).toBe('Apps');
    expect(titleForPath('/practice/s/1/review')).toBe('Practice');
    expect(titleForPath('/imagine')).toBe('Imagine');
    expect(titleForPath('/animate')).toBe('Animate');
    expect(titleForPath('/look')).toBe('Look');
    expect(titleForPath('/sing')).toBe('Sing');
    expect(titleForPath('/sound')).toBe('Sound');
    expect(titleForPath('/enhance')).toBe('Enhance');
    expect(titleForPath('/cutout')).toBe('Cutout');
    expect(titleForPath('/present/new')).toBe('Present');
    expect(titleForPath('/ask/t/1')).toBe('Ask');
    expect(titleForPath('/personas/p1/memory')).toBe('Persona');
    expect(titleForPath('/settings/data-privacy')).toBe('Settings');
    expect(titleForPath('/labs')).toBe('Labs & API');
  });
});

describe('CommandPalette and shell shortcut', () => {
  it('opens with Ctrl+K, filters commands and navigates with Enter', async () => {
    const onToggleCalm = vi.fn();
    const { user } = renderWithProviders(
      <AppShell personas={personas} onToggleCalm={onToggleCalm}>
        <LocationProbe />
      </AppShell>,
      { route: '/' },
    );
    await user.keyboard('{Control>}k{/Control}');
    const input = await screen.findByRole('searchbox', { name: 'Search commands' });
    await waitFor(() => expect(input).toHaveFocus());
    expect(screen.getByRole('dialog', { name: 'Command palette' })).toBeInTheDocument();

    await user.type(input, 'ask');
    expect(screen.getByRole('option', { name: /Go to Ask/ })).toBeInTheDocument();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/ask'));

    await user.keyboard('{Control>}k{/Control}');
    const inputAgain = await screen.findByRole('searchbox', { name: 'Search commands' });
    await user.type(inputAgain, 'calm');
    await user.keyboard('{Enter}');
    expect(onToggleCalm).toHaveBeenCalledTimes(1);

    await user.keyboard('{Control>}k{/Control}');
    await screen.findByRole('searchbox', { name: 'Search commands' });
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument(),
    );
  });

  it('navigates between filtered options with arrow keys', async () => {
    const { user } = renderWithProviders(
      <AppShell personas={personas}>
        <LocationProbe />
      </AppShell>,
      { route: '/' },
    );
    await user.keyboard('{Control>}k{/Control}');
    const input = await screen.findByRole('searchbox', { name: 'Search commands' });
    await user.type(input, 'go to');
    await user.keyboard('{ArrowDown}{Enter}');
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/practice'));
  });
});
