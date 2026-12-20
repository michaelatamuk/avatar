import { afterEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { AudioDescriptionStudio } from './AudioDescriptionStudio';
import { CampaignStudio } from './CampaignStudio';
import { ChoreoStudio } from './ChoreoStudio';
import { LiveShowStudio } from './LiveShowStudio';
import { LookbookStudio } from './LookbookStudio';
import { MediaDeskStudio } from './MediaDeskStudio';
import { PuppetStudio } from './PuppetStudio';
import { TabletopStudio } from './TabletopStudio';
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
    { order: 1, speaker: 'Mara', text: 'We found the lantern.' },
    { order: 2, speaker: 'Tom', text: 'Let us head north.' },
  ],
  speakers: ['Mara', 'Tom'],
  chapters: [
    {
      order: 1,
      title: 'We found the lantern.',
      start_turn: 1,
      end_turn: 2,
      summary: 'We found the lantern.',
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

describe('Wave 2 batch 4 studio integrations', () => {
  it('scribes a tabletop campaign from session notes', async () => {
    const campaign = {
      id: 'campaign-1',
      name: 'The Lantern Road',
      created_at: NOW,
      npcs: [{ id: 'innkeeper', name: 'Mara the Innkeeper', role: 'Innkeeper' }],
      inventory: [],
      notes: [{ id: 'note-1', title: '', text: 'Mara: We found the lantern.', at: NOW }],
      log: [],
      rules: 'local dice, shared inventory and campaign notes; no per-line cloud calls',
    };
    fetchMock = installFetchMock([
      {
        path: '/api/tabletop/npcs',
        body: {
          npcs: [
            {
              id: 'innkeeper',
              name: 'Mara the Innkeeper',
              role: 'Innkeeper',
              traits: ['warm'],
              hook: 'Knows every rumour.',
              voice_hint: 'Chatty.',
            },
          ],
          rules: 'local-first',
        },
      },
      { path: '/api/tabletop/campaigns', body: { campaigns: [campaign] } },
      {
        method: 'POST',
        path: '/api/tabletop/campaigns/campaign-1/scribe',
        body: { ...campaign, scribe },
      },
    ]);
    const { user } = renderWithProviders(<TabletopStudio />, { route: '/studios/tabletop' });
    const board = await screen.findByRole('region', { name: 'Campaign sheet' });
    await user.click(
      within(board).getByRole('button', { name: 'Label speakers & chapters' }),
    );
    const result = await within(board).findByLabelText('Tabletop scribe');
    expect(within(result).getByText('Mara')).toBeInTheDocument();
    expect(within(result).getByText('Tom')).toBeInTheDocument();
    expect(within(result).getByText(/1\. We found the lantern\./)).toBeInTheDocument();
  });

  it('scans a live show document into the intro with a preview', async () => {
    const show = {
      id: 'lvs-1',
      title: 'Friday Workshop',
      host: 'Mara',
      intro: '',
      cues: [],
      scribe: null,
      scan: null,
      label: 'Local show rundown',
      note: 'Local-only show rundown.',
      created_at: NOW,
      updated_at: NOW,
      page_url: '/api/live-show/projects/lvs-1/page',
      export_url: '/api/live-show/projects/lvs-1/export?format=html',
      json_url: '/api/live-show/projects/lvs-1/export?format=json',
    };
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/live-show/projects', body: { projects: [show] } },
      {
        method: 'POST',
        path: '/api/live-show/projects/lvs-1/scan',
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return {
            ...show,
            intro: scan.text,
            scan: { ...scan, updated_intro: true },
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<LiveShowStudio />, { route: '/studios/live-show' });
    const region = await screen.findByRole('region', { name: 'Add show cue' });
    await user.upload(
      within(region).getByLabelText('Show document'),
      new File([scan.text], 'notes.txt', { type: 'text/plain' }),
    );
    await user.click(within(region).getByRole('button', { name: 'Scan document' }));
    const preview = await within(region).findByLabelText('Live Show scan preview');
    expect(within(preview).getByText(/Scanned notes.txt/)).toBeInTheDocument();
    expect(within(preview).getByText(/Updated the show intro/)).toBeInTheDocument();
    expect(within(preview).getByText(/folded lanterns every winter/)).toBeInTheDocument();
    expect((submitted!.get('file') as File).name).toBe('notes.txt');
    expect(submitted!.get('replace')).toBe('false');
  });

  it('scans a choreo document into routine notes', async () => {
    const routine = {
      id: 'cho-1',
      title: 'Lantern Shuffle',
      song_title: 'Paper Lanterns',
      bpm: 120,
      style: 'beginner',
      moves: [],
      notes: '',
      scribe: null,
      scan: null,
      label: 'Local routine sheet',
      note: 'Local-only choreography sheet.',
      created_at: NOW,
      updated_at: NOW,
      page_url: '/api/choreo/projects/cho-1/page',
      export_url: '/api/choreo/projects/cho-1/export?format=html',
      json_url: '/api/choreo/projects/cho-1/export?format=json',
    };
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/choreo/projects', body: { projects: [routine] } },
      {
        method: 'POST',
        path: '/api/choreo/projects/cho-1/scan',
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return { ...routine, notes: scan.text, scan: { ...scan, updated_notes: true } };
        },
      },
    ]);
    const { user } = renderWithProviders(<ChoreoStudio />, { route: '/studios/choreo' });
    const region = await screen.findByRole('region', { name: 'Add routine move' });
    await user.upload(
      within(region).getByLabelText('Routine document'),
      new File([scan.text], 'notes.txt', { type: 'text/plain' }),
    );
    await user.click(within(region).getByRole('button', { name: 'Scan document' }));
    const preview = await within(region).findByLabelText('Choreo scan preview');
    expect(within(preview).getByText(/Updated the routine notes/)).toBeInTheDocument();
    expect(within(preview).getByText(/folded lanterns every winter/)).toBeInTheDocument();
    expect((submitted!.get('file') as File).name).toBe('notes.txt');
  });

  it('scans a puppet play document into play notes', async () => {
    const puppet = {
      id: 'ppt-1',
      title: 'The Lost Lantern',
      moral: 'Asking for help is brave.',
      cast: [{ id: 'fox', name: 'Rusty the Fox', color: '#d97706', trait: 'curious' }],
      scenes: [],
      notes: '',
      scribe: null,
      scan: null,
      label: 'Illustrated puppet play',
      note: 'Local-only kids puppet play.',
      created_at: NOW,
      updated_at: NOW,
      page_url: '/api/puppet/projects/ppt-1/page',
      export_url: '/api/puppet/projects/ppt-1/export?format=html',
    };
    fetchMock = installFetchMock([
      voicesRoute,
      { path: '/api/puppet/projects', body: { projects: [puppet] } },
      {
        method: 'POST',
        path: '/api/puppet/projects/ppt-1/scan',
        body: { ...puppet, notes: scan.text, scan: { ...scan, updated_notes: true } },
      },
    ]);
    const { user } = renderWithProviders(<PuppetStudio />, { route: '/studios/puppet' });
    const region = await screen.findByRole('region', { name: 'Add play scene' });
    await user.upload(
      within(region).getByLabelText('Play document'),
      new File([scan.text], 'notes.txt', { type: 'text/plain' }),
    );
    await user.click(within(region).getByRole('button', { name: 'Scan document' }));
    const preview = await within(region).findByLabelText('Puppet scan preview');
    expect(within(preview).getByText(/Updated the play notes/)).toBeInTheDocument();
    expect(within(preview).getByText(/folded lanterns every winter/)).toBeInTheDocument();
  });

  it('scans a visual novel document into story notes', async () => {
    const novel = {
      id: 'vn-1',
      title: 'The Lantern Road',
      premise: '',
      style: 'watercolor',
      scenes: [],
      notes: '',
      scribe: null,
      scan: null,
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
        path: '/api/visual-novel/projects/vn-1/scan',
        body: { ...novel, notes: scan.text, scan: { ...scan, updated_notes: true } },
      },
    ]);
    const { user } = renderWithProviders(<VisualNovelStudio />, {
      route: '/studios/visual-novel',
    });
    const region = await screen.findByRole('region', { name: 'Add story scene' });
    await user.upload(
      within(region).getByLabelText('Story document'),
      new File([scan.text], 'notes.txt', { type: 'text/plain' }),
    );
    await user.click(within(region).getByRole('button', { name: 'Scan document' }));
    const preview = await within(region).findByLabelText('Visual Novel scan preview');
    expect(within(preview).getByText(/Updated the story notes/)).toBeInTheDocument();
    expect(within(preview).getByText(/folded lanterns every winter/)).toBeInTheDocument();
  });

  it('scans a campaign brief document into the key message', async () => {
    const project = {
      id: 'cmp-1',
      title: 'Spring launch',
      product: 'Lantern Notes',
      audience: 'busy families',
      key_message: '',
      tone: 'warm',
      tone_title: 'Warm',
      channels: ['social'],
      variants: [],
      scan: null,
      label: 'Template copy draft',
      note: 'Local-only campaign drafts.',
      created_at: NOW,
      updated_at: NOW,
      page_url: '/api/campaign/projects/cmp-1/page',
      export_url: '/api/campaign/projects/cmp-1/export?format=html',
      json_url: '/api/campaign/projects/cmp-1/export?format=json',
    };
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      { path: '/api/campaign/projects', body: { projects: [project] } },
      {
        method: 'POST',
        path: '/api/campaign/projects/cmp-1/scan',
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return {
            ...project,
            key_message: scan.text,
            scan: { ...scan, updated_key_message: true },
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<CampaignStudio />, { route: '/studios/campaign' });
    const region = await screen.findByRole('region', { name: 'Campaign actions' });
    await user.upload(
      within(region).getByLabelText('Campaign brief document'),
      new File([scan.text], 'notes.txt', { type: 'text/plain' }),
    );
    await user.click(within(region).getByRole('button', { name: 'Scan document' }));
    const preview = await within(region).findByLabelText('Campaign scan preview');
    expect(within(preview).getByText(/Updated the key message/)).toBeInTheDocument();
    expect(within(preview).getByText(/folded lanterns every winter/)).toBeInTheDocument();
    expect((submitted!.get('file') as File).name).toBe('notes.txt');
  });

  it('scans a lookbook document into the intro', async () => {
    const project = {
      id: 'lb-1',
      title: 'Autumn Notes',
      season: 'FW 2026',
      intro: '',
      style: 'cinematic',
      looks: [],
      scan: null,
      label: 'Local lookbook',
      note: 'Local-only lookbook.',
      created_at: NOW,
      updated_at: NOW,
      page_url: '/api/lookbook/projects/lb-1/page',
      export_url: '/api/lookbook/projects/lb-1/export?format=html',
    };
    fetchMock = installFetchMock([
      { path: '/api/lookbook/projects', body: { projects: [project] } },
      {
        method: 'POST',
        path: '/api/lookbook/projects/lb-1/scan',
        body: {
          ...project,
          intro: scan.text,
          scan: { ...scan, updated_intro: true },
        },
      },
    ]);
    const { user } = renderWithProviders(<LookbookStudio />, { route: '/studios/lookbook' });
    const region = await screen.findByRole('region', { name: 'Add look' });
    await user.upload(
      within(region).getByLabelText('Lookbook document'),
      new File([scan.text], 'notes.txt', { type: 'text/plain' }),
    );
    await user.click(within(region).getByRole('button', { name: 'Scan document' }));
    const preview = await within(region).findByLabelText('Lookbook scan preview');
    expect(within(preview).getByText(/Updated the intro/)).toBeInTheDocument();
    expect(within(preview).getByText(/folded lanterns every winter/)).toBeInTheDocument();
  });

  it('runs local Cutout on a lookbook look image', async () => {
    const look = {
      id: 'lbl-1',
      order: 1,
      title: 'Coat and scarf',
      caption: '',
      pieces: 'wool coat, cashmere scarf',
      prompt: 'Editorial photo of a wool coat',
      image_id: 'img-lb-1',
      image_url: '/api/imagine/images/img-lb-1',
      image_generator: 'local-demo',
    };
    const project = {
      id: 'lb-1',
      title: 'Autumn Notes',
      season: 'FW 2026',
      intro: '',
      style: 'cinematic',
      looks: [look],
      scan: null,
      label: 'Local lookbook',
      note: 'Local-only lookbook.',
      created_at: NOW,
      updated_at: NOW,
      page_url: '/api/lookbook/projects/lb-1/page',
      export_url: '/api/lookbook/projects/lb-1/export?format=html',
    };
    fetchMock = installFetchMock([
      { path: '/api/lookbook/projects', body: { projects: [project] } },
      {
        method: 'POST',
        path: '/api/lookbook/projects/lb-1/looks/lbl-1/cutout',
        body: {
          ...look,
          cutout_id: 'cut-1',
          cutout_url: '/api/cutout/images/cut-1',
          cutout_label: 'Local edit',
          cutout_note: 'Local demo cutout removes uniform backgrounds.',
          cutout_source: 'look image',
        },
      },
    ]);
    const { user } = renderWithProviders(<LookbookStudio />, { route: '/studios/lookbook' });
    const board = await screen.findByRole('region', { name: 'Lookbook looks' });
    await user.click(
      within(board).getByRole('button', { name: 'Remove background (Cutout)' }),
    );
    const cutout = await within(board).findByLabelText('Cutout: Coat and scarf');
    expect(within(cutout).getByRole('img', { name: 'Cutout: Coat and scarf' })).toHaveAttribute(
      'src',
      '/api/cutout/images/cut-1',
    );
    expect(within(cutout).getByText('Local edit')).toBeInTheDocument();
    expect(within(cutout).getByRole('link', { name: 'Download cutout PNG' })).toHaveAttribute(
      'href',
      '/api/cutout/images/cut-1',
    );
  });

  it('creates a media record directly from a scanned document', async () => {
    const suggestion = {
      title: 'market-notes',
      source: 'market-notes.txt',
      notes: scan.text,
      excerpt: scan.text,
      scan: { ...scan, filename: 'market-notes.txt' },
      label: 'Suggested record fields',
      note: 'Suggestion only - no ledger record was created.',
      created: false,
    };
    const record = {
      id: 'prv-1',
      title: 'market-notes',
      creator: '',
      source: 'scanned document',
      licence: '',
      disclosure_status: 'unknown',
      disclosure_title: 'Unknown / not stated',
      notes: scan.text,
      excerpt: scan.text,
      original_filename: 'market-notes.txt',
      media_type: 'text/plain',
      bytes: 37,
      sha256: 'b'.repeat(64),
      created_at: NOW,
      updated_at: NOW,
      label: 'Local media ledger',
      note: 'Local intake ledger.',
      scan: { ...scan, filename: 'market-notes.txt' },
      file_url: '/api/provenance/records/prv-1/file',
      page_url: '/api/provenance/records/prv-1/page',
      export_url: '/api/provenance/records/prv-1/export?format=html',
    };
    let submitted: FormData | null = null;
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
      { method: 'POST', path: '/api/provenance/scan', body: suggestion },
      {
        method: 'POST',
        path: '/api/provenance/records/from-scan',
        status: 201,
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return record;
        },
      },
    ]);
    const { user } = renderWithProviders(<MediaDeskStudio />, {
      route: '/studios/provenance',
    });
    const region = await screen.findByRole('region', { name: 'Register media' });
    await user.upload(
      within(region).getByLabelText('Document to scan'),
      new File([scan.text], 'market-notes.txt', { type: 'text/plain' }),
    );
    await user.click(within(region).getByRole('button', { name: 'Scan document' }));
    await within(region).findByLabelText('Scanned record suggestion');
    await user.click(within(region).getByRole('button', { name: 'Create record from scan' }));
    const details = screen.getByRole('region', { name: 'Record details' });
    expect(await within(details).findByText('market-notes')).toBeInTheDocument();
    expect(within(details).getByText(/folded lanterns every winter/)).toBeInTheDocument();
    expect((submitted!.get('file') as File).name).toBe('market-notes.txt');
    expect(
      fetchMock!.calls.some(
        (call) => call.method === 'POST' && call.url === '/api/provenance/records/from-scan',
      ),
    ).toBe(true);
  });

  it('scans an audio description document into project notes', async () => {
    const baseProject = {
      id: 'ad-1',
      title: 'Garden film',
      video_filename: 'ad-1-video.mp4',
      video_media_type: 'video/mp4',
      video_bytes: 13,
      duration_seconds: 0,
      cues: [],
      notes: '',
      scan: null,
      label: 'Synthetic narration',
      note: 'Local-only audio description.',
      narration_ready: false,
      narration_url: '',
      narration_bytes: 0,
      narration_duration_seconds: 0,
      narration_rendered_at: '',
      narration_language: 'en',
      narration_voice_id: 'default',
      narration_note: '',
      muxed_ready: false,
      muxed_url: '',
      muxed_bytes: 0,
      muxed_rendered_at: '',
      muxed_note: '',
      created_at: NOW,
      updated_at: NOW,
      video_url: '/api/audio-description/projects/ad-1/video',
      srt_url: '/api/audio-description/projects/ad-1/srt',
    };
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      voicesRoute,
      {
        path: '/api/audio-description/info',
        body: {
          label: 'Synthetic narration',
          local_only: true,
          video_types: ['video/mp4'],
          ffmpeg_available: false,
          note: 'Local-only.',
        },
      },
      { path: '/api/audio-description/projects', body: { projects: [baseProject] } },
      {
        method: 'POST',
        path: '/api/audio-description/projects/ad-1/scan',
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return {
            ...baseProject,
            notes: scan.text,
            scan: { ...scan, updated_notes: true, updated_title: false },
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<AudioDescriptionStudio />, {
      route: '/studios/audio-description',
    });
    const region = await screen.findByRole('region', { name: 'Add description cue' });
    await user.upload(
      within(region).getByLabelText('Description document'),
      new File([scan.text], 'notes.txt', { type: 'text/plain' }),
    );
    await user.click(within(region).getByRole('button', { name: 'Scan document' }));
    const preview = await within(region).findByLabelText('Audio Description scan preview');
    expect(within(preview).getByText(/Updated the project notes/)).toBeInTheDocument();
    expect(within(preview).getByText(/folded lanterns every winter/)).toBeInTheDocument();
    expect((submitted!.get('file') as File).name).toBe('notes.txt');
  });
});
