import { afterEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { AccessStudio } from './AccessStudio';
import { BriefingStudio } from './BriefingStudio';
import { DocumentaryStudio } from './DocumentaryStudio';
import { MediaDeskStudio } from './MediaDeskStudio';
import { ShortsStudio } from './ShortsStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const scribe = {
  turns: [
    { order: 1, speaker: 'Mara', text: 'We agreed to launch on Friday.' },
    { order: 2, speaker: 'Tom', text: 'I will send the invite list.' },
  ],
  speakers: ['Mara', 'Tom'],
  chapters: [
    {
      order: 1,
      title: 'We agreed to launch on Friday.',
      start_turn: 1,
      end_turn: 2,
      summary: 'We agreed to launch on Friday.',
    },
  ],
  speaker_count: 2,
  label: 'Local speaker labels',
  note: 'Scribe ran locally with a rule-based speaker/chapter pass.',
  created_at: NOW,
};

const scan = {
  filename: 'notes.txt',
  source: 'text',
  text: 'Mara: We agreed to launch on Friday.\nTom: I will send the invite list.',
  chars: 60,
  words: 11,
  tables: [],
  label: 'Local document scan',
  note: 'Text extracted locally from text.',
  created_at: NOW,
};

const briefingBase = {
  id: 'brf-1',
  title: 'Launch sync',
  source_label: 'Weekly meeting',
  transcript: 'Mara: We agreed to launch on Friday.\nTom: I will send the invite list.',
  analysis: null,
  scribe: null,
  scan: null,
  label: 'Local briefing',
  note: 'Local-only briefing.',
  created_at: NOW,
  updated_at: NOW,
  page_url: '/api/briefing/projects/brf-1/page',
  export_url: '/api/briefing/projects/brf-1/export?format=html',
  json_url: '/api/briefing/projects/brf-1/export?format=json',
};

describe('Wave 2 studio integrations', () => {
  it('labels briefing speakers/chapters and scans a document into the transcript', async () => {
    fetchMock = installFetchMock([
      { path: '/api/briefing/projects', body: { projects: [briefingBase] } },
      {
        method: 'POST',
        path: '/api/briefing/projects/brf-1/scribe',
        body: { ...briefingBase, scribe },
      },
      {
        method: 'POST',
        path: '/api/briefing/projects/brf-1/scan',
        body: (request: RecordedRequest) => {
          const form = request.body as FormData;
          expect((form.get('file') as File).name).toBe('notes.txt');
          expect(form.get('replace')).toBe('false');
          return {
            ...briefingBase,
            transcript: scan.text,
            source_label: 'notes',
            scan,
            scribe: null,
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<BriefingStudio />, { route: '/studios/briefing' });
    await screen.findByRole('heading', { name: 'Turn a transcript into a local briefing' });
    const details = await screen.findByRole('region', { name: 'Briefing details' });

    await user.click(within(details).getByRole('button', { name: 'Label speakers & chapters' }));
    const scribeRegion = await screen.findByLabelText('Briefing scribe');
    expect(within(scribeRegion).getByText('Mara')).toBeInTheDocument();
    expect(within(scribeRegion).getByText('Tom')).toBeInTheDocument();
    expect(within(scribeRegion).getByText(/1\. We agreed to launch on Friday\./)).toBeInTheDocument();

    await user.upload(
      within(details).getByLabelText('Scan a document into the transcript (optional)'),
      new File([scan.text], 'notes.txt', { type: 'text/plain' }),
    );
    await user.click(within(details).getByRole('button', { name: 'Scan document' }));
    expect(
      await within(details).findByText(/Scanned notes.txt: 60 chars · 11 words/),
    ).toBeInTheDocument();
    expect(within(details).getByText(/Transcript: Mara: We agreed/)).toBeInTheDocument();
  });

  it('labels shorts chapters from clip captions', async () => {
    const shortsProject = {
      id: 'sh-1',
      title: 'Long talk',
      media_url: '/api/shorts/projects/sh-1/media',
      media_media_type: 'video/mp4',
      duration_seconds: 20,
      clips: [
        {
          id: 'shc-1',
          order: 1,
          title: 'Opening',
          start_seconds: 0,
          end_seconds: 8,
          caption: 'Mara: We agreed to launch on Friday.',
          rendered: false,
          render_url: '',
          render_bytes: 0,
          rendered_at: '',
        },
      ],
      chapters: [],
      speakers: [],
      scribe: null,
      ffmpeg_available: false,
      label: 'Shorts - local',
      note: 'Local-only clip planning.',
      created_at: NOW,
      updated_at: NOW,
      plan_url: '/api/shorts/projects/sh-1/export?format=json',
      srt_url: '/api/shorts/projects/sh-1/export?format=srt',
    };
    fetchMock = installFetchMock([
      {
        path: '/api/shorts/info',
        body: {
          ffmpeg_available: false,
          media_types: ['video/mp4'],
          label: 'Shorts - local',
          local_only: true,
          note: 'Rendering needs local ffmpeg.',
        },
      },
      { path: '/api/shorts/projects', body: { projects: [shortsProject] } },
      {
        method: 'POST',
        path: '/api/shorts/projects/sh-1/scribe',
        body: { ...shortsProject, chapters: scribe.chapters, speakers: scribe.speakers, scribe },
      },
    ]);
    const { user } = renderWithProviders(<ShortsStudio />, { route: '/studios/shorts' });
    const workspace = await screen.findByRole('region', { name: 'Shorts workspace' });
    await user.click(
      within(workspace).getByRole('button', { name: 'Label speakers & chapters' }),
    );
    const chapters = await within(workspace).findByLabelText('Shorts scribe chapters');
    expect(within(chapters).getByText('Mara')).toBeInTheDocument();
    expect(within(chapters).getByText('Tom')).toBeInTheDocument();
    expect(within(chapters).getAllByText(/We agreed to launch on Friday\./).length).toBeGreaterThan(0);
  });

  it('labels documentary speakers/chapters from real sources', async () => {
    const docProject = {
      id: 'doc-1',
      title: 'The Lantern Makers',
      subject: 'A village craft',
      intro: '',
      sources: [
        {
          id: 'dcs-1',
          order: 1,
          title: 'Interview with Mara',
          kind: 'interview',
          kind_title: 'Interview transcript',
          date_label: '',
          transcript: 'Mara: We folded lanterns every winter.\nTom: Families passed it down.',
          label: 'Real source',
          note: 'Provided by you; kept local.',
          created_at: NOW,
        },
      ],
      chapters: [],
      scribe: null,
      label: 'Documentary treatment',
      note: 'Local-only documentary planning.',
      created_at: NOW,
      updated_at: NOW,
      page_url: '/api/documentary/projects/doc-1/page',
      export_url: '/api/documentary/projects/doc-1/export?format=html',
    };
    fetchMock = installFetchMock([
      { path: '/api/documentary/projects', body: { projects: [docProject] } },
      {
        method: 'POST',
        path: '/api/documentary/projects/doc-1/scribe',
        body: { ...docProject, scribe },
      },
    ]);
    const { user } = renderWithProviders(<DocumentaryStudio />, {
      route: '/studios/documentary',
    });
    const workspace = await screen.findByRole('region', { name: 'Documentary treatment' });
    await user.click(
      within(workspace).getByRole('button', { name: 'Label speakers & chapters' }),
    );
    const scribeRegion = await within(workspace).findByLabelText('Documentary scribe');
    expect(within(scribeRegion).getByText('Mara')).toBeInTheDocument();
    expect(
      within(scribeRegion).getAllByText(/We agreed to launch on Friday\./).length,
    ).toBeGreaterThan(0);
  });

  it('scans a document into Access Studio source text', async () => {
    const accessProject = {
      id: 'acc-1',
      title: 'Opening hours',
      source_text: '',
      lines: [],
      scan: null,
      label: 'Easy-read draft',
      note: 'Local-only easy-read builder.',
      created_at: NOW,
      updated_at: NOW,
      page_url: '/api/access/projects/acc-1/page',
      export_url: '/api/access/projects/acc-1/export?format=html',
    };
    const scannedProject = {
      ...accessProject,
      source_text: 'The library opens at nine. It closes at six.',
      scan: {
        ...scan,
        filename: 'hours.txt',
        text: 'The library opens at nine. It closes at six.',
        chars: 44,
        words: 8,
      },
    };
    fetchMock = installFetchMock([
      { path: '/api/access/projects', body: { projects: [accessProject] } },
      {
        method: 'POST',
        path: '/api/access/projects/acc-1/scan',
        body: scannedProject,
      },
    ]);
    const { user } = renderWithProviders(<AccessStudio />, { route: '/studios/access' });
    const board = await screen.findByRole('region', { name: 'Easy-read draft' });
    const addRegion = screen.getByRole('region', { name: 'Add easy-read line' });
    await user.upload(
      within(addRegion).getByLabelText('Document file'),
      new File(['The library opens at nine.'], 'hours.txt', { type: 'text/plain' }),
    );
    await within(addRegion).findByText('hours.txt');
    await user.click(within(addRegion).getByRole('button', { name: 'Scan document' }));
    expect(await within(addRegion).findByText(/Scanned hours.txt/)).toBeInTheDocument();
    expect(
      within(board).getByText(/Source text: The library opens at nine/),
    ).toBeInTheDocument();
  });

  it('shows local media verification results in Media Desk', async () => {
    const record = {
      id: 'prv-1',
      title: 'Market photo',
      creator: 'Mara',
      source: 'Camera card',
      licence: 'CC BY 4.0',
      disclosure_status: 'human-made',
      disclosure_title: 'Human-made',
      notes: '',
      original_filename: 'market.png',
      media_type: 'image/png',
      bytes: 27,
      sha256: 'a'.repeat(64),
      media_verify: null,
      media_error: null,
      verified_at: '',
      created_at: NOW,
      updated_at: NOW,
      label: 'Local media ledger',
      note: 'Local intake ledger.',
      file_url: '/api/provenance/records/prv-1/file',
      page_url: '/api/provenance/records/prv-1/page',
      export_url: '/api/provenance/records/prv-1/export?format=html',
    };
    fetchMock = installFetchMock([
      {
        path: '/api/provenance/info',
        body: {
          statuses: [{ id: 'human-made', title: 'Human-made' }],
          label: 'Local media ledger',
          local_only: true,
          c2pa_signed: false,
          note: 'Local ledger.',
        },
      },
      { path: '/api/provenance/records', body: { records: [record] } },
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
          verified_at: NOW,
          media_verify: {
            filename: 'market.png',
            size_bytes: 27,
            sha256: 'a'.repeat(64),
            label: 'Local media checks',
            note: 'Local metadata/marker/hash checks only — probabilistic and not a definitive authenticity verdict; no cloud detector is called.',
            metadata: {},
            checks: [
              { id: 'sha256', status: 'info', label: 'SHA-256', detail: 'a'.repeat(64) },
              {
                id: 'format',
                status: 'info',
                label: 'Image format',
                detail: 'PNG 24×24',
              },
              {
                id: 'ai_markers',
                status: 'unknown',
                label: 'AI-generation markers',
                detail: 'No embedded marker found; absence does not prove real footage',
              },
            ],
          },
        },
      },
    ]);
    const { user } = renderWithProviders(<MediaDeskStudio />, {
      route: '/studios/provenance',
    });
    const details = await screen.findByRole('region', { name: 'Record details' });
    await user.click(within(details).getByRole('button', { name: 'Verify file hash' }));
    const media = await within(details).findByLabelText('Local media verification');
    expect(within(media).getByText('Local media checks')).toBeInTheDocument();
    expect(within(media).getByText('Image format')).toBeInTheDocument();
    expect(within(media).getByText('PNG 24×24')).toBeInTheDocument();
    expect(within(media).getByText(/not a definitive authenticity verdict/)).toBeInTheDocument();
  });
});
