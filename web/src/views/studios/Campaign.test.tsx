import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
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
    let campaignBody: Record<string, unknown> | null = null;
    fetchMock = installFetchMock([
      { path: '/api/campaign/projects', body: { projects: [] } },
      { method: 'POST', path: '/api/campaign/projects', status: 201, body: project },
      { method: 'POST', path: '/api/campaign/projects/cmp-1/generate', body: generated },
      {
        method: 'PUT',
        path: '/api/campaign/projects/cmp-1',
        body: (request: RecordedRequest) => {
          campaignBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...generated,
            title: 'Autumn launch',
            product: 'Lantern Notes Pro',
            audience: 'busy teams',
            key_message: 'a calmer week for every team',
            tone: 'bold',
            tone_title: 'Bold',
            channels: ['email', 'video'],
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<CampaignStudio />, { route: '/studios/campaign' });
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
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
    await user.click(within(actions).getByRole('button', { name: 'Copy campaign copy' }));
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('Spring launch - campaign copy'),
    );
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('Lantern Notes: made with care'),
    );
    expect(
      await within(actions).findByRole('button', { name: 'Campaign copy copied' }),
    ).toBeInTheDocument();

    await user.click(within(actions).getByRole('button', { name: 'Edit campaign' }));
    expect(within(actions).getByLabelText('Campaign title')).toHaveValue('Spring launch');
    expect(within(actions).getByLabelText('Product or brand')).toHaveValue('Lantern Notes');
    expect(within(actions).getByLabelText('Audience')).toHaveValue('busy families');
    expect(within(actions).getByLabelText('Key message')).toHaveValue(
      'a calmer way to plan the week',
    );
    expect(within(actions).getByLabelText('Tone')).toHaveValue('warm');
    await user.clear(within(actions).getByLabelText('Campaign title'));
    await user.type(within(actions).getByLabelText('Campaign title'), 'Autumn launch');
    await user.clear(within(actions).getByLabelText('Product or brand'));
    await user.type(within(actions).getByLabelText('Product or brand'), 'Lantern Notes Pro');
    await user.clear(within(actions).getByLabelText('Audience'));
    await user.type(within(actions).getByLabelText('Audience'), 'busy teams');
    await user.clear(within(actions).getByLabelText('Key message'));
    await user.type(
      within(actions).getByLabelText('Key message'),
      'a calmer week for every team',
    );
    await user.selectOptions(within(actions).getByLabelText('Tone'), 'bold');
    expect(within(actions).getByLabelText('Social post')).toBeChecked();
    expect(within(actions).getByLabelText('Email')).toBeChecked();
    expect(within(actions).getByLabelText('Short video script')).not.toBeChecked();
    await user.click(within(actions).getByLabelText('Social post'));
    await user.click(within(actions).getByLabelText('Short video script'));
    await user.click(within(actions).getByRole('button', { name: 'Save campaign' }));
    expect(
      await within(board).findByRole('heading', { name: 'Autumn launch' }),
    ).toBeInTheDocument();
    expect(campaignBody).toEqual({
      title: 'Autumn launch',
      product: 'Lantern Notes Pro',
      audience: 'busy teams',
      key_message: 'a calmer week for every team',
      tone: 'bold',
      channels: ['email', 'video'],
    });
  });
});
