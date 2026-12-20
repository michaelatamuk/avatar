import { afterEach, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { ScanDocumentPanel } from './ScanDocumentPanel';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

describe('Scan document panel', () => {
  it('uploads a document and shows extracted text, counts and note', async () => {
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      {
        method: 'POST',
        path: '/api/scan/document',
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return {
            filename: 'notes.txt',
            source: 'text',
            text: 'Hello scan world.',
            chars: 17,
            words: 3,
            tables: [['a', 'b']],
            label: 'Local document scan',
            note: 'Text extracted locally from text.',
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<ScanDocumentPanel />, { route: '/tools' });
    expect(screen.getByRole('heading', { name: 'Scan a document' })).toBeInTheDocument();
    const file = new File(['Hello scan world.'], 'notes.txt', { type: 'text/plain' });
    await user.upload(screen.getByLabelText('Document file'), file);
    await user.click(screen.getByRole('button', { name: 'Scan document' }));

    expect(await screen.findByText('Hello scan world.')).toBeInTheDocument();
    expect(screen.getByText(/17 chars/)).toBeInTheDocument();
    expect(screen.getByText(/3 words/)).toBeInTheDocument();
    expect(screen.getByText(/1 table row/i)).toBeInTheDocument();
    expect(screen.getByText('Local document scan')).toBeInTheDocument();
    expect(screen.getByText('Text extracted locally from text.')).toBeInTheDocument();
    expect(submitted).not.toBeNull();
    expect((submitted!.get('file') as File).name).toBe('notes.txt');
  });

  it('shows the honest OCR error inline', async () => {
    fetchMock = installFetchMock([
      {
        method: 'POST',
        path: '/api/scan/document',
        status: 422,
        body: {
          detail:
            'OCR needs a local OCR worker for images/PDF; upload TXT, Markdown, CSV or DOCX, or connect a local OCR worker.',
        },
      },
    ]);
    const { user } = renderWithProviders(<ScanDocumentPanel />, { route: '/tools' });
    const file = new File(['fake-pdf'], 'scan.pdf', { type: 'application/pdf' });
    await user.upload(screen.getByLabelText('Document file'), file);
    await user.click(screen.getByRole('button', { name: 'Scan document' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /OCR needs a local OCR worker for images\/PDF/,
    );
  });
});
