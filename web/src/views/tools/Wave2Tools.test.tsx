import { afterEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { OtherToolsView } from '../studios/OtherToolsView';
import { ScribeTextPanel } from './ScribeTextPanel';
import { VerifyMediaPanel } from './VerifyMediaPanel';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

describe('Wave 2 tools', () => {
  it('scribes pasted text into speakers and chapters', async () => {
    let submitted: Record<string, unknown> | null = null;
    fetchMock = installFetchMock([
      {
        method: 'POST',
        path: '/api/scribe/analyze',
        body: (request: RecordedRequest) => {
          submitted = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            turns: [
              { order: 1, speaker: 'Mara', text: 'Hello there.' },
              { order: 2, speaker: 'Tom', text: 'Welcome to the show.' },
            ],
            speakers: ['Mara', 'Tom'],
            chapters: [
              {
                order: 1,
                title: 'Hello there.',
                start_turn: 1,
                end_turn: 2,
                summary: 'Hello there.',
              },
            ],
            speaker_count: 2,
            label: 'Local speaker labels',
            note: 'Scribe ran locally with a rule-based speaker/chapter pass.',
            created_at: NOW,
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<ScribeTextPanel />, { route: '/tools' });
    expect(screen.getByRole('heading', { name: 'Label speakers and chapters' })).toBeInTheDocument();
    await user.click(screen.getByLabelText('Transcript or text'));
    await user.paste('Mara: Hello there.\nTom: Welcome to the show.');
    await user.click(screen.getByRole('button', { name: 'Scribe text' }));
    const result = await screen.findByLabelText('Scribe result');
    expect(within(result).getByText('Mara')).toBeInTheDocument();
    expect(within(result).getByText('Tom')).toBeInTheDocument();
    expect(within(result).getByText(/1\. Hello there\./)).toBeInTheDocument();
    expect(submitted).toEqual({ text: 'Mara: Hello there.\nTom: Welcome to the show.' });
  });

  it('checks a media file locally from the Tools panel', async () => {
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      {
        method: 'POST',
        path: '/api/verify/media',
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return {
            filename: 'market.png',
            size_bytes: 27,
            sha256: 'b'.repeat(64),
            label: 'Local media checks',
            note: 'Local metadata/marker/hash checks only — not a definitive authenticity verdict.',
            metadata: {},
            checks: [
              { id: 'sha256', status: 'info', label: 'SHA-256', detail: 'b'.repeat(64) },
              { id: 'format', status: 'info', label: 'Image format', detail: 'PNG 24×24' },
            ],
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<VerifyMediaPanel />, { route: '/tools' });
    expect(screen.getByRole('heading', { name: 'Check a media file locally' })).toBeInTheDocument();
    await user.upload(
      screen.getByLabelText('Media file'),
      new File(['fake-png'], 'market.png', { type: 'image/png' }),
    );
    await user.click(screen.getByRole('button', { name: 'Check media locally' }));
    const result = await screen.findByLabelText('Media verification result');
    expect(within(result).getByText('market.png')).toBeInTheDocument();
    expect(within(result).getByText('Local media checks')).toBeInTheDocument();
    expect(within(result).getByText('Image format')).toBeInTheDocument();
    expect(within(result).getByText(/not a definitive authenticity verdict/)).toBeInTheDocument();
    expect(submitted).not.toBeNull();
    expect((submitted!.get('file') as File).name).toBe('market.png');
  });

  it('exposes Scan, Verify, Revoice and Scribe cards and panels under /tools', () => {
    renderWithProviders(<OtherToolsView />, { route: '/tools' });
    expect(screen.getByRole('link', { name: 'Open Scan document' })).toHaveAttribute(
      'href',
      '#tool-scan',
    );
    expect(screen.getByRole('link', { name: 'Open Verify media' })).toHaveAttribute(
      'href',
      '#tool-verify',
    );
    expect(screen.getByRole('link', { name: 'Open Revoice speech' })).toHaveAttribute(
      'href',
      '#tool-revoice',
    );
    expect(screen.getByRole('link', { name: 'Open Scribe text' })).toHaveAttribute(
      'href',
      '#tool-scribe',
    );
    expect(screen.getByRole('region', { name: 'Scan a document' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Verify media' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Revoice a speech clip' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Scribe text' })).toBeInTheDocument();
  });
});
