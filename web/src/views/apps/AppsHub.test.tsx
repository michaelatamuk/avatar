import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '../../test/render';
import { AppsHubView } from './AppsHubView';

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  window.localStorage.clear();
});

describe('Apps hub', () => {
  it('renders one readable grid of all apps with working category filters', () => {
    renderWithProviders(<AppsHubView />, { route: '/apps' });

    expect(screen.getByRole('heading', { name: 'Choose an app' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Talking video & chat/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Images/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Animation & 3D/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Photo & video questions/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Music & sound/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Characters/ })).toBeInTheDocument();

    const links = screen.getAllByRole('link');
    const hrefs = links.map((link) => link.getAttribute('href'));
    for (const href of [
      '/present/quick',
      '/talk',
      '/present',
      '/imagine',
      '/animate',
      '/look',
      '/sing',
      '/sound',
      '/personas/new',
      '/enhance',
      '/cutout',
      '/dress',
      '/clean',
      '/revoice',
      '/sculpt',
      '/restyle',
      '/relight',
    ]) {
      expect(hrefs).toContain(href);
    }
    expect(screen.getByRole('button', { name: /All apps/ })).toHaveTextContent('All apps 17');
    expect(within(screen.getByLabelText('Apps')).getAllByRole('article')).toHaveLength(17);
  });

  it('filters by category and search through URL state', async () => {
    const { unmount } = renderWithProviders(<AppsHubView />, {
      route: '/apps?category=visual',
    });
    expect(screen.getByRole('link', { name: /Imagine/ })).toHaveAttribute('href', '/imagine');
    expect(screen.queryByRole('link', { name: /Animate/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Images/ })).toHaveAttribute('aria-pressed', 'true');
    unmount();

    const { user } = renderWithProviders(<AppsHubView />, { route: '/apps' });
    await user.type(screen.getByLabelText('Search apps'), 'sing');
    expect(screen.getByRole('link', { name: /Sing/ })).toHaveAttribute('href', '/sing');
    expect(screen.queryByRole('link', { name: /Animate/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Recently used')).not.toBeInTheDocument();
  });

  it('pins and unpins quick apps with a four-app limit', async () => {
    const { user } = renderWithProviders(<AppsHubView />, { route: '/apps' });

    const unpinImagine = await screen.findByRole('button', { name: 'Unpin Imagine' });
    expect(unpinImagine).toHaveAttribute('aria-pressed', 'true');
    const pinLook = screen.getByRole('button', { name: 'Pin Look' });
    expect(pinLook).toBeDisabled();

    await user.click(unpinImagine);
    expect(screen.getByRole('button', { name: 'Pin Imagine' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pin Look' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Pin Look' }));
    expect(screen.getByRole('button', { name: 'Unpin Look' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(window.localStorage.getItem('avatar.pinnedApps.v1')).toContain('"look"');
    expect(window.localStorage.getItem('avatar.pinnedApps.v1')).not.toContain('"imagine"');

    expect(screen.getByRole('button', { name: /Images/ })).toHaveTextContent('Images 5');
    expect(screen.getByRole('button', { name: /All apps/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('opens from the Home entry with search clearing empty results', async () => {
    const { user } = renderWithProviders(<AppsHubView />, { route: '/apps?q=zzzz' });
    expect(screen.getByText(/No apps match/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByRole('link', { name: /Imagine/ })).toHaveAttribute('href', '/imagine');
  });
});
