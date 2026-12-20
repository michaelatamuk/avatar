import { afterEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { CampaignStudio } from './CampaignStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const project = {
  id: 'cmp-1',
  title: 'Spring launch',
  product: 'Lantern Notes',
  audience: 'busy families',
  key_message: 'a calmer way to plan the week',
  tone: 'warm',
  tone_title: 'Warm',
  channels: ['social', 'email'],
  variants: [] as Record<string, unknown>[],
  label: 'Template copy draft',
  note: 'Local-only campaign drafts: deterministic built-in templates (not an LLM).',
  created_at: NOW,
  updated_at: NOW,
  page_url: '/api/campaign/projects/cmp-1/page',
  export_url: '/api/campaign/projects/cmp-1/export?format=html',
  json_url: '/api/campaign/projects/cmp-1/export?format=json',
};

describe('Campaign Studio', () => {
  it('creates a brief, generates template drafts locally and links exports', async () => {
    const generated = {
      ...project,
      variants: [
        {
          id: 'cmv-1',
          channel: 'social',
          channel_title: 'Social post',
          headline: 'Lantern Notes: made with care',
          body: 'For busy families: a calmer way to plan the week. Made with care.',
          cta: 'Learn more',
          label: 'Template copy draft',
          note: 'Built locally from built-in templates (not an LLM); review before publishing.',
        },
      ],
    };
    fetchMock = installFetchMock([
      { path: '/api/campaign/projects', body: { projects: [] } },
      { method: 'POST', path: '/api/campaign/projects', status: 201, body: project },
      { method: 'POST', path: '/api/campaign/projects/cmp-1/generate', body: generated },
    ]);
    const { user } = renderWithProviders(<CampaignStudio />, { route: '/studios/campaign' });
    await screen.findByRole('heading', { name: 'Draft campaign copy from a short brief' });
    await user.type(screen.getByLabelText('Campaign title'), 'Spring launch');
    await user.type(screen.getByLabelText('Product or brand'), 'Lantern Notes');
    await user.type(screen.getByLabelText('Audience'), 'busy families');
    await user.type(screen.getByLabelText('Key message'), 'a calmer way to plan the week');
    await user.click(screen.getByRole('button', { name: 'Create campaign brief' }));

    const actions = screen.getByRole('region', { name: 'Campaign actions' });
    expect(within(actions).getByRole('link', { name: 'Download HTML pack' })).toHaveAttribute(
      'href',
      '/api/campaign/projects/cmp-1/export?format=html',
    );
    expect(within(actions).getByRole('link', { name: 'Download JSON' })).toHaveAttribute(
      'href',
      '/api/campaign/projects/cmp-1/export?format=json',
    );
    expect(within(actions).getByRole('link', { name: 'Download PDF pack' })).toHaveAttribute(
      'href',
      '/api/campaign/projects/cmp-1/export?format=pdf',
    );
    await user.click(screen.getByRole('button', { name: 'Generate copy drafts' }));
    const board = await screen.findByRole('region', { name: 'Campaign copy drafts' });
    expect(await within(board).findByText('Lantern Notes: made with care')).toBeInTheDocument();
    expect(within(board).getByText('Template copy draft')).toBeInTheDocument();
    expect(within(board).getAllByText(/not an LLM/).length).toBeGreaterThan(0);
    expect(within(board).getByText('CTA: Learn more')).toBeInTheDocument();
  });
});
