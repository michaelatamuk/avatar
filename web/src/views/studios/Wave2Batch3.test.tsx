import { afterEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { AccessStudio } from './AccessStudio';
import { ChoreoStudio } from './ChoreoStudio';
import { DocumentaryStudio } from './DocumentaryStudio';
import { LanguageStudio } from './LanguageStudio';
import { LiveShowStudio } from './LiveShowStudio';
import { MediaDeskStudio } from './MediaDeskStudio';
import { PuppetStudio } from './PuppetStudio';
import { VenueStudio } from './VenueStudio';
import { VisualNovelStudio } from './VisualNovelStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const voicesRoute = {
  path: '/api/voices',
  body: {
    voices: [{ id: 'default', name: 'Default voice', languages: ['en'], clone: false }],
    default_voice: 'default',
  },
};

const scribe = {
  turns: [
    { order: 1, speaker: 'Mara', text: 'Welcome to the show.' },
    { order: 2, speaker: 'Tom', text: 'Glad to be here.' },
  ],
  speakers: ['Mara', 'Tom'],
  chapters: [
    {
      order: 1,
      title: 'Welcome to the show.',
      start_turn: 1,
      end_turn: 2,
      summary: 'Welcome to the show.',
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
  text: 'Mara: We folded lanterns every winter.',
  chars: 37,
  words: 6,
  tables: [],
  label: 'Local document scan',
  note: 'Text extracted locally from text.',
  created_at: NOW,
};

describe('Wave 2 batch 3 studio integrations', () => {
  it('labels live show speakers and chapters from cues', async () => {
    const show = {
      id: 'lvs-1',
      title: 'Friday Workshop',
      host: 'Mara',
      intro: '',
      cues: [
        {
          id: 'lsc-1',
          order: 1,
          title: 'Opening',
          kind: 'intro',
          kind_title: 'Intro',
          offset_seconds: 0,
          duration_seconds: 120,
          overlay_text: '',
          notes: 'Mara: Welcome to the show.',
        },
      ],
      scribe: null,
      label: 'Local show rundown',
      note: 'Local-only show rundown.',
      created_at: NOW,
      updated_at: NOW,
      page_url: '/api/live-show/projects/lvs-1/page',
      export_url: '/api/live-show/projects/lvs-1/export?format=html',
      json_url: '/api/live-show/projects/lvs-1/export?format=json',
    };
    fetchMock = installFetchMock([
      { path: '/api/live-show/projects', body: { projects: [show] } },
      {
        method: 'POST',
        path: '/api/live-show/projects/lvs-1/scribe',
        body: { ...show, scribe },
      },
    ]);
    const { user } = renderWithProviders(<LiveShowStudio />, { route: '/studios/live-show' });
    const board = await screen.findByRole('region', { name: 'Show rundown' });
    await user.click(
      within(board).getByRole('button', { name: 'Label speakers & chapters' }),
    );
    const result = await within(board).findByLabelText('Live Show scribe');
    expect(within(result).getByText('Mara')).toBeInTheDocument();
    expect(within(result).getByText('Tom')).toBeInTheDocument();
    expect(within(result).getByText(/1\. Welcome to the show\./)).toBeInTheDocument();
  });

  it('labels access studio speakers from source text', async () => {
    const access = {
      id: 'acc-1',
      title: 'Opening hours',
      source_text: 'Mara: The library opens at nine.\nTom: It closes at six.',
      lines: [],
      scan: null,
      scribe: null,
      label: 'Easy-read draft',
      note: 'Local-only easy-read builder.',
      created_at: NOW,
      updated_at: NOW,
      page_url: '/api/access/projects/acc-1/page',
      export_url: '/api/access/projects/acc-1/export?format=html',
    };
    fetchMock = installFetchMock([
      { path: '/api/access/projects', body: { projects: [access] } },
      {
        method: 'POST',
        path: '/api/access/projects/acc-1/scribe',
        body: { ...access, scribe },
      },
    ]);
    const { user } = renderWithProviders(<AccessStudio />, { route: '/studios/access' });
    const board = await screen.findByRole('region', { name: 'Easy-read draft' });
    await user.click(
      within(board).getByRole('button', { name: 'Label speakers & chapters' }),
    );
    const result = await within(board).findByLabelText('Access scribe');
    expect(within(result).getByText('Mara')).toBeInTheDocument();
    expect(within(result).getByText('Tom')).toBeInTheDocument();
  });

  it('scans a venue document into the intro with a text preview', async () => {
    const venue = {
      id: 'ven-1',
      title: 'Lantern Hall',
      place: 'Ground floor gallery',
      intro: '',
      access_note: '',
      style: 'cinematic',
      spots: [],
      scan: null,
      label: 'Local venue walkthrough',
      note: 'Local-only venue walkthrough.',
      created_at: NOW,
      updated_at: NOW,
      page_url: '/api/venue/projects/ven-1/page',
      export_url: '/api/venue/projects/ven-1/export?format=html',
    };
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      voicesRoute,
      { path: '/api/venue/projects', body: { projects: [venue] } },
      {
        method: 'POST',
        path: '/api/venue/projects/ven-1/scan',
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return { ...venue, intro: scan.text, scan };
        },
      },
    ]);
    const { user } = renderWithProviders(<VenueStudio />, { route: '/studios/venue' });
    const region = await screen.findByRole('region', { name: 'Add venue spot' });
    await user.upload(
      within(region).getByLabelText('Venue document'),
      new File([scan.text], 'notes.txt', { type: 'text/plain' }),
    );
    await user.click(within(region).getByRole('button', { name: 'Scan document' }));
    const preview = await within(region).findByLabelText('Venue scan preview');
    expect(within(preview).getByText(/Scanned notes.txt/)).toBeInTheDocument();
    expect(within(preview).getByText(/We folded lanterns every winter/)).toBeInTheDocument();
    expect((submitted!.get('file') as File).name).toBe('notes.txt');
    expect(submitted!.get('replace')).toBe('false');
  });

  it('scans a documentary document into a new source', async () => {
    const existingSource = {
      id: 'dcs-1',
      order: 1,
      title: 'Interview with Mara',
      kind: 'interview',
      kind_title: 'Interview transcript',
      date_label: '',
      transcript: 'Mara: Existing interview.',
      label: 'Real source',
      note: 'Provided by you; kept local.',
      created_at: NOW,
    };
    const scannedSource = {
      id: 'dcs-2',
      order: 2,
      title: 'notes',
      kind: 'note',
      kind_title: 'Research note',
      date_label: '',
      transcript: scan.text,
      label: 'Research note',
      note: 'Scanned document text; kept local. Not generated by AI.',
      created_at: NOW,
    };
    const documentary = {
      id: 'doc-1',
      title: 'The Lantern Makers',
      subject: 'A village craft',
      intro: '',
      sources: [existingSource],
      chapters: [],
      scribe: null,
      scan: null,
      label: 'Documentary treatment',
      note: 'Local-only documentary planning.',
      created_at: NOW,
      updated_at: NOW,
      page_url: '/api/documentary/projects/doc-1/page',
      export_url: '/api/documentary/projects/doc-1/export?format=html',
    };
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/documentary/projects', body: { projects: [documentary] } },
      {
        method: 'POST',
        path: '/api/documentary/projects/doc-1/scan',
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return {
            ...documentary,
            sources: [existingSource, scannedSource],
            scan: {
              ...scan,
              source_id: 'dcs-2',
              source_title: 'notes',
              replaced: false,
            },
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<DocumentaryStudio />, {
      route: '/studios/documentary',
    });
    const board = await screen.findByRole('region', { name: 'Documentary treatment' });
    const region = screen.getByRole('region', { name: 'Add real source' });
    await user.upload(
      within(region).getByLabelText('Source document'),
      new File([scan.text], 'notes.txt', { type: 'text/plain' }),
    );
    await user.click(within(region).getByRole('button', { name: 'Scan document' }));
    const preview = await within(region).findByLabelText('Documentary scan preview');
    expect(within(preview).getByText(/Scanned notes.txt/)).toBeInTheDocument();
    expect(await within(board).findByText(/We folded lanterns every winter/)).toBeInTheDocument();
    expect((submitted!.get('file') as File).name).toBe('notes.txt');
    expect(submitted!.get('replace')).toBe('false');
  });

  it('labels visual novel speakers and chapters from scenes', async () => {
    const novel = {
      id: 'vn-1',
      title: 'The Lantern Road',
      premise: '',
      style: 'watercolor',
      scenes: [
        {
          id: 'vns-1',
          order: 1,
          title: 'Gate',
          speaker: 'Mara',
          text: 'The gate is open.',
          prompt: 'A gate',
          style: 'watercolor',
          image_id: '',
          image_url: '',
          image_generator: '',
          choices: [],
        },
        {
          id: 'vns-2',
          order: 2,
          title: 'Path',
          speaker: 'Tom',
          text: 'Let us go in.',
          prompt: 'A path',
          style: 'watercolor',
          image_id: '',
          image_url: '',
          image_generator: '',
          choices: [],
        },
      ],
      scribe: null,
      label: 'Illustrated story',
      note: 'Local-only visual novel.',
      created_at: NOW,
      updated_at: NOW,
      page_url: '/api/visual-novel/projects/vn-1/page',
      export_url: '/api/visual-novel/projects/vn-1/export?format=html',
    };
    fetchMock = installFetchMock([
      { path: '/api/visual-novel/projects', body: { projects: [novel] } },
      {
        method: 'POST',
        path: '/api/visual-novel/projects/vn-1/scribe',
        body: { ...novel, scribe },
      },
    ]);
    const { user } = renderWithProviders(<VisualNovelStudio />, {
      route: '/studios/visual-novel',
    });
    const board = await screen.findByRole('region', { name: 'Story scenes' });
    await user.click(
      within(board).getByRole('button', { name: 'Label speakers & chapters' }),
    );
    const result = await within(board).findByLabelText('Visual Novel scribe');
    expect(within(result).getByText('Mara')).toBeInTheDocument();
    expect(within(result).getByText('Tom')).toBeInTheDocument();
  });

  it('labels puppet play speakers using cast names', async () => {
    const puppet = {
      id: 'ppt-1',
      title: 'The Lost Lantern',
      moral: 'Asking for help is brave.',
      cast: [
        { id: 'fox', name: 'Rusty the Fox', color: '#d97706', trait: 'curious' },
        { id: 'owl', name: 'Olive the Owl', color: '#6d28d9', trait: 'calm' },
      ],
      scenes: [
        {
          id: 'pps-1',
          order: 1,
          title: 'Opening',
          speaker_id: 'fox',
          text: 'Where is the lantern?',
          sound_effect: '',
          narration_ready: false,
          narration_url: '',
          narration_note: '',
          narration_label: 'Synthetic narration',
        },
      ],
      scribe: null,
      label: 'Illustrated puppet play',
      note: 'Local-only kids puppet play.',
      created_at: NOW,
      updated_at: NOW,
      page_url: '/api/puppet/projects/ppt-1/page',
      export_url: '/api/puppet/projects/ppt-1/export?format=html',
    };
    const puppetScribe = {
      ...scribe,
      speakers: ['Rusty the Fox', 'Olive the Owl'],
    };
    fetchMock = installFetchMock([
      voicesRoute,
      { path: '/api/puppet/projects', body: { projects: [puppet] } },
      {
        method: 'POST',
        path: '/api/puppet/projects/ppt-1/scribe',
        body: { ...puppet, scribe: puppetScribe },
      },
    ]);
    const { user } = renderWithProviders(<PuppetStudio />, { route: '/studios/puppet' });
    const board = await screen.findByRole('region', { name: 'Puppet play scenes' });
    await user.click(
      within(board).getByRole('button', { name: 'Label speakers & chapters' }),
    );
    const result = await within(board).findByLabelText('Puppet scribe');
    expect(within(result).getByText('Rusty the Fox')).toBeInTheDocument();
    expect(within(result).getByText('Olive the Owl')).toBeInTheDocument();
  });

  it('checks typed pronunciation text in Language Studio', async () => {
    const deck = {
      id: 'lng-1',
      title: 'Travel Spanish',
      language: 'es',
      language_title: 'Spanish',
      level: 'beginner',
      phrases: [
        {
          id: 'lnp-1',
          order: 1,
          source: 'Good morning',
          target: 'Buenos dias',
          note: 'greeting',
          pronunciation: null,
        },
      ],
      label: 'Local phrasebook',
      note: 'Local-only phrasebook.',
      created_at: NOW,
      updated_at: NOW,
      page_url: '/api/language/decks/lng-1/page',
      export_url: '/api/language/decks/lng-1/export?format=html',
    };
    const pronunciation = {
      deck_id: 'lng-1',
      phrase_id: 'lnp-1',
      target: 'Buenos dias',
      spoken_text: 'Buenos dias',
      score: 100,
      matched: true,
      feedback: 'Excellent match - the typed text matches the phrase closely.',
      method: 'normalized-text-similarity',
      label: 'Local text comparison',
      note: 'Deterministic text similarity on typed words only - no audio is recorded or analysed. Real pronunciation scoring needs a local speech/phoneme model.',
      created_at: NOW,
    };
    let submitted: Record<string, unknown> | null = null;
    fetchMock = installFetchMock([
      voicesRoute,
      { path: '/api/language/decks', body: { decks: [deck] } },
      {
        method: 'POST',
        path: '/api/language/decks/lng-1/phrases/lnp-1/pronunciation',
        body: (request: RecordedRequest) => {
          submitted = JSON.parse(String(request.body)) as Record<string, unknown>;
          return pronunciation;
        },
      },
    ]);
    const { user } = renderWithProviders(<LanguageStudio />, { route: '/studios/language' });
    const board = await screen.findByRole('region', { name: 'Phrasebook' });
    await user.type(within(board).getByLabelText('Type what you would say'), 'Buenos dias');
    await user.click(within(board).getByRole('button', { name: 'Check pronunciation' }));
    const result = await within(board).findByLabelText('Pronunciation check result');
    expect(within(result).getByText('Text match score: 100/100')).toBeInTheDocument();
    expect(within(result).getByText(/Excellent match/)).toBeInTheDocument();
    expect(within(result).getByText(/no audio is recorded or analysed/)).toBeInTheDocument();
    expect(submitted).toEqual({ spoken_text: 'Buenos dias' });
  });

  it('labels choreo speakers and chapters from moves', async () => {
    const routine = {
      id: 'cho-1',
      title: 'Lantern Shuffle',
      song_title: 'Paper Lanterns',
      bpm: 120,
      style: 'beginner',
      moves: [
        {
          id: 'chm-1',
          order: 1,
          name: 'Step touch',
          counts: 8,
          instruction: 'Right then left.',
          formation: 'Two lines',
        },
      ],
      scribe: null,
      label: 'Local routine sheet',
      note: 'Local-only choreography sheet.',
      created_at: NOW,
      updated_at: NOW,
      page_url: '/api/choreo/projects/cho-1/page',
      export_url: '/api/choreo/projects/cho-1/export?format=html',
      json_url: '/api/choreo/projects/cho-1/export?format=json',
    };
    fetchMock = installFetchMock([
      { path: '/api/choreo/projects', body: { projects: [routine] } },
      {
        method: 'POST',
        path: '/api/choreo/projects/cho-1/scribe',
        body: { ...routine, scribe },
      },
    ]);
    const { user } = renderWithProviders(<ChoreoStudio />, { route: '/studios/choreo' });
    const board = await screen.findByRole('region', { name: 'Routine timeline' });
    await user.click(
      within(board).getByRole('button', { name: 'Label speakers & chapters' }),
    );
    const result = await within(board).findByLabelText('Choreo scribe');
    expect(within(result).getByText('Mara')).toBeInTheDocument();
    expect(within(result).getByText(/1\. Welcome to the show\./)).toBeInTheDocument();
  });

  it('scans a provenance document to suggest record fields without creating one', async () => {
    const suggestion = {
      title: 'market-notes',
      source: 'market-notes.txt',
      notes: 'Mara: Field recording notes for the market scene.',
      excerpt: 'Mara: Field recording notes for the market scene.',
      scan: {
        ...scan,
        filename: 'market-notes.txt',
        text: 'Mara: Field recording notes for the market scene.',
      },
      label: 'Suggested record fields',
      note: 'Suggestion only - no ledger record was created. Review these fields, choose the media file, then register it.',
      created: false,
    };
    fetchMock = installFetchMock([
      {
        path: '/api/provenance/info',
        body: {
          statuses: [{ id: 'unknown', title: 'Unknown / not stated' }],
          label: 'Local media ledger',
          local_only: true,
          c2pa_signed: false,
          note: 'Local ledger.',
        },
      },
      { path: '/api/provenance/records', body: { records: [] } },
      {
        method: 'POST',
        path: '/api/provenance/scan',
        body: suggestion,
      },
    ]);
    const { user } = renderWithProviders(<MediaDeskStudio />, {
      route: '/studios/provenance',
    });
    const region = await screen.findByRole('region', { name: 'Register media' });
    expect(
      within(region).getByRole('heading', { name: 'Scan a document for a new record' }),
    ).toBeInTheDocument();
    await user.upload(
      within(region).getByLabelText('Document to scan'),
      new File([suggestion.notes], 'market-notes.txt', { type: 'text/plain' }),
    );
    await user.click(within(region).getByRole('button', { name: 'Scan document' }));
    const preview = await within(region).findByLabelText('Scanned record suggestion');
    expect(within(preview).getByText(/Suggested record fields/)).toBeInTheDocument();
    expect(within(region).getByLabelText('Title')).toHaveValue('market-notes');
    expect(within(region).getByLabelText('Source')).toHaveValue('market-notes.txt');
    expect(within(region).getByLabelText('Notes')).toHaveValue(suggestion.notes);
    expect(within(preview).getByLabelText('Extracted document text')).toHaveTextContent(
      'Mara: Field recording notes for the market scene.',
    );
    expect(
      fetchMock.calls.some(
        (call) => call.method === 'POST' && call.url === '/api/provenance/records',
      ),
    ).toBe(false);
  });
});
