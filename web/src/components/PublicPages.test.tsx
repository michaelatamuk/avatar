import { afterEach, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { installFetchMock, type FetchMock } from '../test/fetchMock';
import { renderWithProviders } from '../test/render';
import { EmbedPage } from './EmbedPage';
import { SharePage } from './SharePage';
import { VerifyPage } from './VerifyPage';

let fetchMock: FetchMock | null = null;
afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

describe('public pages still render after the shell changes', () => {
  it('renders the verify page with its upload form and home link', () => {
    renderWithProviders(<VerifyPage />, { route: '/verify' });
    expect(screen.getByRole('heading', { name: 'Check an Avatar export' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open studio' })).toHaveAttribute('href', '/');
    expect(screen.getByText(/Upload an MP4, PNG or WAV/)).toBeInTheDocument();
  });

  it('renders a shared conversation with its AI label and verification chip', async () => {
    fetchMock = installFetchMock([
      {
        path: '/api/share/token-1',
        body: {
          kind: 'conversation',
          token: 'token-1',
          title: 'Story time',
          label: 'AI-generated',
          persona_name: 'Nova',
          persona_tagline: 'Companion',
          messages: [
            {
              id: 'm1',
              role: 'assistant',
              content: 'Once upon a time.',
              created_at: '2026-01-15T10:00:00Z',
            },
          ],
          created_at: '2026-01-15T10:00:00Z',
        },
      },
    ]);
    renderWithProviders(<SharePage token="token-1" />, { route: '/share/token-1' });
    expect(await screen.findByRole('heading', { name: 'Story time' })).toBeInTheDocument();
    expect(screen.getByText('AI-generated')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'AI-generated · How this was made' })).toHaveAttribute(
      'href',
      '/verify',
    );
  });

  it('renders the embed host page with brand, stage mount and verification footer', () => {
    renderWithProviders(<EmbedPage token="token-1" />, { route: '/embed/token-1' });
    expect(screen.getByText('AVATAR')).toBeInTheDocument();
    expect(screen.getByText('AI-generated chat · Powered by Avatar')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'AI-generated · How this was made' })).toHaveAttribute(
      'href',
      '/verify',
    );
  });
});
