import { afterEach, describe, expect, it } from 'vitest';
import { installFetchMock, type FetchMock } from '../test/fetchMock';
import {
  STORYBOOK_CONSENT_PROMPT,
  addDocentItem,
  approveDocentItem,
  createMemoirExportJob,
  createMemoirSession,
  createReminiscenceSession,
  createStorybookStory,
  docentAsk,
  docentEntry,
  downloadMemoirExport,
  downloadStorybookExport,
  memoirExportJob,
  memoirPrompts,
  memoirSessions,
  reorderMemoirSessions,
  updateDocentItem,
  updateReminiscenceSettings,
  updateStorybookStory,
  uploadStorybookVoice,
} from './studios';

let fetchMock: FetchMock | null = null;
afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const job = {
  id: 'memoir-export-abc',
  format: 'zip',
  status: 'ready' as const,
  error: null,
  bytes: 4200,
  filename: 'memoir-pack.zip',
  media_type: 'application/zip',
  created_at: '2026-01-15T10:00:00Z',
  updated_at: '2026-01-15T10:00:01Z',
  download_url: '/api/memoir/export/jobs/memoir-export-abc/download',
};

describe('studios API client', () => {
  it('covers memoir prompts, multipart sessions, ordering, exports and estate-safe downloads', async () => {
    fetchMock = installFetchMock([
      { path: '/api/memoir/prompts', body: { week: '2026-W03', index: 1, total: 3, prompt: 'P', next_prompts: [], all_prompts: [] } },
      { path: '/api/memoir/sessions', body: { sessions: [] } },
      { method: 'POST', path: '/api/memoir/sessions', body: { id: 'chapter-1' } },
      { method: 'PUT', path: '/api/memoir/sessions/order', body: { sessions: [] } },
      { method: 'POST', path: '/api/memoir/export/jobs', body: job },
      { path: '/api/memoir/export/jobs/memoir-export-abc', body: job },
      { path: '/api/memoir/export/jobs/memoir-export-abc/download', body: { ok: true } },
    ]);
    await expect(memoirPrompts('2026-W03')).resolves.toMatchObject({ week: '2026-W03' });
    expect(fetchMock.calls[0].url).toBe('/api/memoir/prompts?week=2026-W03');
    await memoirSessions();
    await createMemoirSession({
      prompt: 'First job',
      title: 'Bakery',
      transcript: 'I worked at the bakery.',
      transcript_source: 'typed',
      photos: [new File(['png'], 'old.png', { type: 'image/png' })],
      photoCaptions: ['Main Street'],
    });
    const form = fetchMock.calls.find((call) => call.method === 'POST' && call.url === '/api/memoir/sessions')
      ?.body as FormData;
    expect(form.get('prompt')).toBe('First job');
    expect(form.get('title')).toBe('Bakery');
    expect(form.get('transcript_source')).toBe('typed');
    expect(form.get('photo_captions')).toBe('Main Street');
    expect(form.get('photos')).toBeTruthy();

    await reorderMemoirSessions(['b', 'a']);
    const orderCall = fetchMock.calls.find((call) => call.url === '/api/memoir/sessions/order');
    expect(orderCall?.method).toBe('PUT');
    expect(orderCall?.body).toBe(JSON.stringify({ ids: ['b', 'a'] }));

    const queued = await createMemoirExportJob('zip');
    expect(queued.status).toBe('ready');
    await expect(memoirExportJob('memoir-export-abc')).resolves.toMatchObject({ id: job.id });
    const file = await downloadMemoirExport(job);
    expect(file.filename).toBe('memoir-pack.zip');
    expect(file.blob).toBeTruthy();
  });

  it('covers storybook voice consent, editing, narration exports and docent curation', async () => {
    fetchMock = installFetchMock([
      { method: 'POST', path: '/api/storybook/voices', body: { available: true, consent: true, voice_id: 'parent-1' } },
      { method: 'PUT', path: '/api/storybook/stories/story-1', body: { id: 'story-1', lines: ['One.'] } },
      { path: '/api/storybook/stories/story-1/export', body: 'export-bytes' },
      { method: 'POST', path: '/api/docent/corpus', body: { id: 'item-1' } },
      { method: 'PUT', path: '/api/docent/corpus/item-1', body: { id: 'item-1', approved: false } },
      { method: 'POST', path: '/api/docent/corpus/item-1/approve', body: { id: 'item-1', approved: true } },
      { method: 'POST', path: '/api/docent/ask', body: { answered: false, citations: [] } },
      { path: '/api/docent/entry', body: { entry_url: 'https://museum.example.test/docent/main' } },
      { method: 'PUT', path: '/api/reminiscence/settings', body: { transcript_retention: true, staff_name: 'Nurse Lee' } },
      { method: 'POST', path: '/api/reminiscence/sessions', body: { id: 'remin-1' } },
    ]);
    await uploadStorybookVoice(
      new File(['wav'], 'parent.wav', { type: 'audio/wav' }),
      true,
      STORYBOOK_CONSENT_PROMPT,
    );
    const voiceForm = fetchMock.calls.find((call) => call.url === '/api/storybook/voices')
      ?.body as FormData;
    expect(voiceForm.get('consent')).toBe('true');
    expect(voiceForm.get('attestation')).toBe(STORYBOOK_CONSENT_PROMPT);
    expect(voiceForm.get('narrator_is_parent')).toBe('true');

    await updateStorybookStory('story-1', { title: 'New title', lines: ['One.'] });
    const storyPut = fetchMock.calls.find((call) => call.method === 'PUT');
    expect(storyPut?.body).toBe(JSON.stringify({ title: 'New title', lines: ['One.'] }));
    const exported = await downloadStorybookExport('story-1', 'zip');
    expect(exported.filename).toBe('story.zip');

    await addDocentItem({
      question: 'Q?',
      answer: 'A.',
      source_title: 'Guide',
      curator_name: 'Dr Curator',
      approved: false,
    });
    await updateDocentItem('item-1', { answer: 'B.' });
    await approveDocentItem('item-1', 'Dr Curator');
    await docentAsk('When?');
    await docentEntry('https://museum.example.test');
    expect(fetchMock.calls.some((call) => call.url === '/api/docent/entry?studio_url=https%3A%2F%2Fmuseum.example.test')).toBe(true);

    await updateReminiscenceSettings({ transcript_retention: true, staff_name: 'Nurse Lee' });
    await createReminiscenceSession({
      theme: 'childhood',
      staff_name: 'Nurse Lee',
      transcript: 'Hopscotch.',
      handoff_notes: 'Calm mood',
      photo: new File(['png'], 'old.png', { type: 'image/png' }),
    });
    const reminForm = fetchMock.calls.find(
      (call) => call.method === 'POST' && call.url === '/api/reminiscence/sessions',
    )?.body as FormData;
    expect(reminForm.get('theme')).toBe('childhood');
    expect(reminForm.get('handoff_notes')).toBe('Calm mood');
    expect(reminForm.get('photo')).toBeTruthy();
  });

  it('creates storybook stories through the typed endpoint', async () => {
    fetchMock = installFetchMock([
      { method: 'POST', path: '/api/storybook/stories', body: { id: 'story-2', theme: 'bedtime' } },
    ]);
    const story = await createStorybookStory({ theme: 'bedtime', child_name: 'Mia', lesson: 'small steps' });
    expect(story.id).toBe('story-2');
    expect(fetchMock.calls[0].body).toBe(
      JSON.stringify({ theme: 'bedtime', child_name: 'Mia', lesson: 'small steps' }),
    );
  });
});
