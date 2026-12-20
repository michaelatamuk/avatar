import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { MediaDeskStudio } from './MediaDeskStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const record = {
  id: 'prv-1',
  title: 'Winter market photo',
  creator: 'Mara',
  source: 'Local camera card',
  licence: 'CC BY 4.0',
  disclosure_status: 'human-made',
  disclosure_title: 'Human-made',
  notes: 'Taken at the winter market.',
  original_filename: 'market.jpg',
  media_type: 'image/jpeg',
  bytes: 27,
  sha256: 'a'.repeat(64),
  created_at: NOW,
  updated_at: NOW,
  label: 'Local media ledger',
  note: 'Local intake ledger. This is not a C2PA signature and does not independently prove authorship.',
  file_url: '/api/provenance/records/prv-1/file',
  page_url: '/api/provenance/records/prv-1/page',
  export_url: '/api/provenance/records/prv-1/export?format=html',
};

describe('Media Desk Studio', () => {
  it('registers a file, shows its hash and links the disclosure page', async () => {
    let detailsBody: Record<string, unknown> | null = null;
    fetchMock = installFetchMock([
      {
        path: '/api/provenance/info',
        body: {
          statuses: [
            { id: 'unknown', title: 'Unknown / not stated' },
            { id: 'human-made', title: 'Human-made' },
            { id: 'ai-generated', title: 'AI-generated' },
            { id: 'ai-assisted', title: 'AI-assisted' },
          ],
          label: 'Local media ledger',
          local_only: true,
          c2pa_signed: false,
          note: 'This is not a C2PA signature and does not independently prove authorship.',
        },
      },
      { path: '/api/provenance/records', body: { records: [] } },
      { method: 'POST', path: '/api/provenance/records', status: 201, body: record },
      {
        method: 'PUT',
        path: '/api/provenance/records/prv-1',
        body: (request: RecordedRequest) => {
          detailsBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...record,
            title: 'Winter market photo (edited)',
            creator: 'Mara Chen',
            source: 'Local camera card',
            licence: 'CC BY-SA 4.0',
            notes: 'Edited ledger notes.',
            disclosure_status: 'ai-assisted',
            disclosure_title: 'AI-assisted',
          };
        },
      },
      {
        method: 'POST',
        path: '/api/provenance/records/prv-1/verify',
        body: {
          record_id: 'prv-1',
          file_present: true,
          matches: true,
          expected_sha256: 'a'.repeat(64),
          actual_sha256: 'a'.repeat(64),
          note: 'SHA-256 of the stored ledger copy matches the recorded hash.',
        },
      },
    ]);
    const { user } = renderWithProviders(<MediaDeskStudio />, {
      route: '/studios/provenance',
    });
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    await screen.findByRole('heading', { name: 'Keep a local media ledger and disclosure pages' });
    expect(screen.getByRole('link', { name: 'Download ledger CSV' })).toHaveAttribute(
      'href',
      '/api/provenance/ledger.csv',
    );
    await user.upload(
      screen.getByLabelText('File'),
      new File(['fake-media-bytes-for-hash'], 'market.jpg', { type: 'image/jpeg' }),
    );
    await user.type(screen.getByLabelText('Title'), 'Winter market photo');
    await user.type(screen.getByLabelText('Creator'), 'Mara');
    await user.type(screen.getByLabelText('Licence'), 'CC BY 4.0');
    await user.selectOptions(screen.getByLabelText('Disclosure status'), 'human-made');
    await user.click(screen.getByRole('button', { name: 'Register media' }));

    const details = screen.getByRole('region', { name: 'Record details' });
    expect(await within(details).findByText('Winter market photo')).toBeInTheDocument();
    expect(within(details).getByText('a'.repeat(64))).toBeInTheDocument();
    expect(within(details).getAllByText('Human-made').length).toBeGreaterThan(0);
    expect(within(details).getByRole('link', { name: 'Download disclosure HTML' })).toHaveAttribute(
      'href',
      '/api/provenance/records/prv-1/export?format=html',
    );
    expect(within(details).getByRole('link', { name: 'Download disclosure PDF' })).toHaveAttribute(
      'href',
      '/api/provenance/records/prv-1/export?format=pdf',
    );
    expect(within(details).getByRole('link', { name: 'Download disclosure JSON' })).toHaveAttribute(
      'href',
      '/api/provenance/records/prv-1/export?format=json',
    );
    expect(within(details).getByRole('link', { name: 'Open disclosure page' })).toHaveAttribute(
      'href',
      '/api/provenance/records/prv-1/page',
    );
    expect(within(details).getByText(/not a C2PA signature/)).toBeInTheDocument();

    await user.click(within(details).getByRole('button', { name: 'Verify file hash' }));
    expect(
      await within(details).findByText(/SHA-256 of the stored ledger copy matches the recorded hash/),
    ).toBeInTheDocument();

    const registerRegion = screen.getByRole('region', { name: 'Register media' });
    const filterInput = within(registerRegion).getByLabelText('Filter ledger');
    await user.type(filterInput, 'no such record');
    expect(
      within(registerRegion).getByText('No records match this filter.'),
    ).toBeInTheDocument();
    await user.clear(filterInput);
    expect(within(registerRegion).getByText('Winter market photo')).toBeInTheDocument();

    await user.click(within(details).getByRole('button', { name: 'Copy SHA-256' }));
    expect(writeText).toHaveBeenCalledWith('a'.repeat(64));
    expect(await within(details).findByText('SHA-256 copied')).toBeInTheDocument();

    await user.click(within(details).getByRole('button', { name: 'Edit record details' }));
    expect(within(details).getByLabelText('Record title')).toHaveValue('Winter market photo');
    expect(within(details).getByLabelText('Record creator')).toHaveValue('Mara');
    expect(within(details).getByLabelText('Record licence')).toHaveValue('CC BY 4.0');
    expect(within(details).getByLabelText('Record source')).toHaveValue('Local camera card');
    expect(within(details).getByLabelText('Record notes')).toHaveValue('Taken at the winter market.');
    await user.clear(within(details).getByLabelText('Record title'));
    expect(within(details).getByRole('button', { name: 'Save details' })).toBeDisabled();
    await user.type(within(details).getByLabelText('Record title'), 'Winter market photo (edited)');
    await user.clear(within(details).getByLabelText('Record creator'));
    await user.type(within(details).getByLabelText('Record creator'), 'Mara Chen');
    await user.clear(within(details).getByLabelText('Record licence'));
    await user.type(within(details).getByLabelText('Record licence'), 'CC BY-SA 4.0');
    await user.selectOptions(within(details).getByLabelText('Update disclosure status'), 'ai-assisted');
    await user.clear(within(details).getByLabelText('Record notes'));
    await user.type(within(details).getByLabelText('Record notes'), 'Edited ledger notes.');
    await user.click(within(details).getByRole('button', { name: 'Save details' }));
    expect(
      await within(details).findByText('Winter market photo (edited)'),
    ).toBeInTheDocument();
    expect(within(details).getByText(/Mara Chen/)).toBeInTheDocument();
    expect(detailsBody).toEqual({
      title: 'Winter market photo (edited)',
      creator: 'Mara Chen',
      source: 'Local camera card',
      licence: 'CC BY-SA 4.0',
      disclosure_status: 'ai-assisted',
      notes: 'Edited ledger notes.',
    });
    expect(within(details).getAllByText('AI-assisted').length).toBeGreaterThan(0);
  });
});
