import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { AccessStudio } from './AccessStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const project = {
  id: 'acc-1',
  title: 'Opening hours',
  source_text: 'The library is open Monday to Friday, and it closes at six.',
  lines: [
    { id: 'acl-1', order: 1, text: 'The library is open Monday to Friday.' },
    { id: 'acl-2', order: 2, text: 'It closes at six.' },
  ],
  label: 'Easy-read draft',
  note: 'Local-only easy-read builder: deterministic rule-based shortening pass (not an LLM).',
  created_at: NOW,
  updated_at: NOW,
  page_url: '/api/access/projects/acc-1/page',
  export_url: '/api/access/projects/acc-1/export?format=html',
};

describe('Access Studio', () => {
  it('drafts easy-read lines and links the accessible page export', async () => {
    let createBody: Record<string, unknown> | null = null;
    let pageBody: Record<string, unknown> | null = null;
    fetchMock = installFetchMock([
      { path: '/api/access/projects', body: { projects: [] } },
      {
        method: 'PUT',
        path: '/api/access/projects/acc-1',
        body: (request: RecordedRequest) => {
          pageBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...project,
            title: 'Opening hours - evening',
            source_text: 'The library is open late on Thursday.',
          };
        },
      },
      {
        method: 'POST',
        path: '/api/access/projects',
        status: 201,
        body: (request: RecordedRequest) => {
          createBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return project;
        },
      },
    ]);
    const { user } = renderWithProviders(<AccessStudio />, { route: '/studios/access' });
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    await screen.findByRole('heading', { name: 'Draft a clear easy-read page' });
    await user.type(screen.getByLabelText('Page title'), 'Opening hours');
    const source = screen.getByLabelText('Source text');
    await user.click(source);
    await user.paste('The library is open Monday to Friday, and it closes at six.');
    await user.click(screen.getByRole('button', { name: 'Draft easy-read page' }));

    const board = await screen.findByRole('region', { name: 'Easy-read draft' });
    expect(within(board).getByRole('link', { name: 'Download easy-read HTML' })).toHaveAttribute(
      'href',
      '/api/access/projects/acc-1/export?format=html',
    );
    expect(within(board).getByRole('link', { name: 'Download easy-read PDF' })).toHaveAttribute(
      'href',
      '/api/access/projects/acc-1/export?format=pdf',
    );
    expect(within(board).getByRole('link', { name: 'Download easy-read JSON' })).toHaveAttribute(
      'href',
      '/api/access/projects/acc-1/export?format=json',
    );
    expect(within(board).getByRole('link', { name: 'Open easy-read page' })).toHaveAttribute(
      'href',
      '/api/access/projects/acc-1/page',
    );
    expect(createBody).toMatchObject({
      title: 'Opening hours',
      source_text: 'The library is open Monday to Friday, and it closes at six.',
    });
    expect(within(board).getByDisplayValue('The library is open Monday to Friday.')).toBeInTheDocument();
    expect(within(board).getByDisplayValue('It closes at six.')).toBeInTheDocument();
    await user.click(within(board).getByRole('button', { name: 'Copy easy-read text' }));
    expect(writeText).toHaveBeenCalledWith('The library is open Monday to Friday.\nIt closes at six.');
    expect(
      await within(board).findByRole('button', { name: 'Easy-read text copied' }),
    ).toBeInTheDocument();
    expect(within(board).getByText(/review before publishing/)).toBeInTheDocument();
    expect(screen.getAllByText(/not an LLM/).length).toBeGreaterThan(0);

    await user.click(within(board).getByRole('button', { name: 'Edit page' }));
    expect(within(board).getByLabelText('Page title')).toHaveValue('Opening hours');
    expect(within(board).getByLabelText('Source text')).toHaveValue(
      'The library is open Monday to Friday, and it closes at six.',
    );
    await user.clear(within(board).getByLabelText('Page title'));
    await user.type(within(board).getByLabelText('Page title'), 'Opening hours - evening');
    await user.clear(within(board).getByLabelText('Source text'));
    await user.type(within(board).getByLabelText('Source text'), 'The library is open late on Thursday.');
    await user.click(within(board).getByRole('button', { name: 'Save page' }));
    expect(
      await within(board).findByRole('heading', { name: 'Opening hours - evening' }),
    ).toBeInTheDocument();
    expect(pageBody).toEqual({
      title: 'Opening hours - evening',
      source_text: 'The library is open late on Thursday.',
    });
  });
});
