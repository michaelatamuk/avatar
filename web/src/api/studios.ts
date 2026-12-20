import { ensureOk, jsonBody, request } from './http';
import type { SoundAttachment } from './sound';

/* ------------------------------------------------------------------ Memoir Studio */

export interface MemoirPhoto {
  filename: string;
  content_type: string;
  bytes: number;
  caption: string;
  added_at: string;
  index: number;
  enhanced_filename?: string | null;
  enhanced_url?: string | null;
  enhanced_label?: string | null;
  enhanced_note?: string | null;
}

export interface MemoirSession {
  id: string;
  prompt: string;
  title: string;
  order: number;
  transcript: string;
  story: string;
  created_at: string;
  kind: string;
  synthetic_answers: boolean;
  has_audio: boolean;
  audio_filename?: string | null;
  audio_content_type?: string | null;
  audio_bytes?: number;
  audio_seconds?: number;
  duration_seconds: number;
  transcript_status: 'none' | 'typed' | 'transcribed';
  transcript_source?: string;
  photos: MemoirPhoto[];
  cleaned_audio_ready?: boolean;
  cleaned_audio_url?: string | null;
  cleaned_audio_note?: string | null;
  cleaned_audio_label?: string | null;
}

export interface MemoirPrompts {
  week: string;
  index: number;
  total: number;
  prompt: string;
  next_prompts: string[];
  all_prompts: string[];
}

export interface MemoirSettings {
  synthetic_answers_consent: boolean;
  executor: { name: string; relationship: string; contact: string; authority_confirmed: boolean };
  next_of_kin: { name: string; relationship: string; contact: string };
  retention_years: number;
  family_default: string;
}

export interface MemoirExportJob {
  id: string;
  format: string;
  status: 'queued' | 'ready' | 'failed';
  error: string | null;
  bytes: number;
  filename: string | null;
  media_type: string | null;
  created_at: string;
  updated_at: string;
  download_url: string | null;
}

export interface MemoirEstate {
  trigger: string;
  posthumous_playback_enabled: boolean;
  retention_years: number;
  executor_name: string;
  executor_contact: string;
  trusted_contact_name: string;
  trusted_contact_contact: string;
  documented_instruction: string;
  labels: Record<string, string>;
  consequences: Record<string, string>;
}

export interface MemoirEstateAccess {
  allowed: boolean;
  requester: string;
  trigger: string;
  playback: string;
  label: string;
  real_recording: boolean;
  family_default: string;
  reason: string;
  posthumous_playback_enabled: boolean;
  retention_years: number;
}

export interface MemoirShareInput {
  resource_type: 'memoir';
  resource_id: string;
  label?: string;
  password?: string;
  expires_hours?: number;
  max_views?: number;
}

async function downloadFile(
  path: string,
  init?: RequestInit,
  fallbackName = 'download.bin',
): Promise<{ blob: Blob; filename: string }> {
  const response = await fetch(path, init);
  await ensureOk(response);
  const disposition = response.headers.get('content-disposition') ?? '';
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  return { blob: await response.blob(), filename: match?.[1] ?? fallbackName };
}

export function memoirPrompts(week?: string): Promise<MemoirPrompts> {
  const query = week ? `?week=${encodeURIComponent(week)}` : '';
  return request<MemoirPrompts>(`/api/memoir/prompts${query}`);
}

export function memoirSettings(): Promise<MemoirSettings> {
  return request<MemoirSettings>('/api/memoir/settings');
}

export function updateMemoirSettings(patch: Record<string, unknown>): Promise<MemoirSettings> {
  return request<MemoirSettings>('/api/memoir/settings', { method: 'PUT', ...jsonBody(patch) });
}

export function memoirSessions(): Promise<{ sessions: MemoirSession[] }> {
  return request<{ sessions: MemoirSession[] }>('/api/memoir/sessions');
}

export function memoirSession(sessionId: string): Promise<MemoirSession> {
  return request<MemoirSession>(`/api/memoir/sessions/${encodeURIComponent(sessionId)}`);
}

export function createMemoirSession(input: {
  prompt: string;
  title?: string;
  transcript?: string;
  transcript_source?: 'typed' | 'transcribed' | '';
  story?: string;
  audio?: Blob | File | null;
  audioFilename?: string;
  photos?: File[];
  photoCaptions?: string[];
}): Promise<MemoirSession> {
  const form = new FormData();
  form.append('prompt', input.prompt);
  if (input.title) form.append('title', input.title);
  if (input.transcript) form.append('transcript', input.transcript);
  if (input.transcript_source) form.append('transcript_source', input.transcript_source);
  if (input.story) form.append('story', input.story);
  for (const caption of input.photoCaptions ?? []) form.append('photo_captions', caption);
  if (input.audio) {
    const filename =
      input.audioFilename ?? (input.audio instanceof File ? input.audio.name : 'recording.webm');
    form.append('audio', input.audio, filename);
  }
  for (const photo of input.photos ?? []) form.append('photos', photo, photo.name);
  return request<MemoirSession>('/api/memoir/sessions', { method: 'POST', body: form });
}

export function deleteMemoirSession(sessionId: string): Promise<void> {
  return request<void>(`/api/memoir/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
}

export function reorderMemoirSessions(ids: string[]): Promise<{ sessions: MemoirSession[] }> {
  return request<{ sessions: MemoirSession[] }>('/api/memoir/sessions/order', {
    method: 'PUT',
    ...jsonBody({ ids }),
  });
}

export function memoirAudioUrl(sessionId: string): string {
  return `/api/memoir/sessions/${encodeURIComponent(sessionId)}/audio`;
}

export function memoirPhotoUrl(sessionId: string, index: number): string {
  return `/api/memoir/sessions/${encodeURIComponent(sessionId)}/photos/${index}`;
}

export function enhanceMemoirPhoto(
  sessionId: string,
  index: number,
  mode = 'restore',
): Promise<MemoirSession> {
  return request<MemoirSession>(
    `/api/memoir/sessions/${encodeURIComponent(sessionId)}/photos/${index}/enhance?mode=${encodeURIComponent(mode)}`,
    { method: 'POST' },
  );
}

export function cleanMemoirRecording(sessionId: string): Promise<MemoirSession> {
  return request<MemoirSession>(
    `/api/memoir/sessions/${encodeURIComponent(sessionId)}/clean`,
    { method: 'POST' },
  );
}

export function memoirExportUrl(format: string): string {
  return `/api/memoir/export?format=${encodeURIComponent(format)}`;
}

export function createMemoirExportJob(format: string): Promise<MemoirExportJob> {
  return request<MemoirExportJob>('/api/memoir/export/jobs', {
    method: 'POST',
    ...jsonBody({ format }),
  });
}

export function memoirExportJobs(): Promise<{ jobs: MemoirExportJob[] }> {
  return request<{ jobs: MemoirExportJob[] }>('/api/memoir/export/jobs');
}

export function memoirExportJob(jobId: string): Promise<MemoirExportJob> {
  return request<MemoirExportJob>(`/api/memoir/export/jobs/${encodeURIComponent(jobId)}`);
}

export function downloadMemoirExport(job: MemoirExportJob): Promise<{ blob: Blob; filename: string }> {
  return downloadFile(
    job.download_url ?? `/api/memoir/export/jobs/${encodeURIComponent(job.id)}/download`,
    undefined,
    job.filename ?? 'memoir-book.zip',
  );
}

export function memoirEstate(): Promise<MemoirEstate> {
  return request<MemoirEstate>('/api/memoir/estate');
}

export function updateMemoirEstate(patch: Record<string, unknown>): Promise<MemoirEstate> {
  return request<MemoirEstate>('/api/memoir/estate', { method: 'PUT', ...jsonBody(patch) });
}

export function checkMemoirEstateAccess(input: {
  requester: string;
  trigger: string;
  playback: string;
}): Promise<MemoirEstateAccess> {
  return request<MemoirEstateAccess>('/api/memoir/estate/access', {
    method: 'POST',
    ...jsonBody(input),
  });
}

/* ------------------------------------------------------------------ Storybook */

export interface StorybookTheme {
  id: string;
  title: string;
}

export interface StorybookSettings {
  banned_words: string[];
  banned_values: string[];
}

export interface StoryParentVoice {
  available: boolean;
  consent: boolean;
  voice_id: string | null;
  bytes?: number;
  content_type?: string;
  created_at?: string | null;
  attested?: boolean;
  sample_hint?: string;
}

export interface StoryWord {
  word: string;
  start_ms: number;
  end_ms: number;
}

export interface StoryNarrationLine {
  text: string;
  start_ms: number;
  end_ms: number;
  words: StoryWord[];
}

export interface StoryNarration {
  id: string;
  duration_ms: number;
  lines: StoryNarrationLine[];
  label: string;
  audio_url: string;
}

export interface Story {
  id: string;
  title: string;
  theme: string;
  theme_title: string;
  child_name: string;
  lesson: string;
  lines: string[];
  created_at: string;
  edited_at?: string;
  illustration: {
    kind: string;
    cloned_child_face: boolean;
    note: string;
  };
  narration: StoryNarration | null;
  ambience?: SoundAttachment | null;
  ambience_sound_id?: string;
  ambience_title?: string;
  ambience_audio_url?: string;
}

export const STORYBOOK_CONSENT_PROMPT =
  'I consent to using my recorded voice locally to narrate stories for my own family.';

export function storybookThemes(): Promise<{ themes: StorybookTheme[] }> {
  return request<{ themes: StorybookTheme[] }>('/api/storybook/themes');
}

export function storybookSettings(): Promise<StorybookSettings> {
  return request<StorybookSettings>('/api/storybook/settings');
}

export function updateStorybookSettings(
  patch: Partial<StorybookSettings>,
): Promise<StorybookSettings> {
  return request<StorybookSettings>('/api/storybook/settings', {
    method: 'PUT',
    ...jsonBody(patch),
  });
}

export function storybookVoices(): Promise<StoryParentVoice> {
  return request<StoryParentVoice>('/api/storybook/voices');
}

export function uploadStorybookVoice(
  audio: Blob | File,
  consent: boolean,
  attestation: string,
  filename = 'parent.wav',
): Promise<StoryParentVoice> {
  const form = new FormData();
  form.append('audio', audio, audio instanceof File ? audio.name : filename);
  form.append('consent', consent ? 'true' : 'false');
  form.append('attestation', attestation);
  form.append('narrator_is_parent', 'true');
  return request<StoryParentVoice>('/api/storybook/voices', { method: 'POST', body: form });
}

export function useStorybookPersonaVoice(personaId: string): Promise<StoryParentVoice> {
  return request<StoryParentVoice>('/api/storybook/voices/from-persona', {
    method: 'POST',
    ...jsonBody({ persona_id: personaId }),
  });
}

export function deleteStorybookVoice(): Promise<void> {
  return request<void>('/api/storybook/voices/parent-1', { method: 'DELETE' });
}

export function storybookStories(): Promise<{ stories: Story[] }> {
  return request<{ stories: Story[] }>('/api/storybook/stories');
}

export function storybookStory(storyId: string): Promise<Story> {
  return request<Story>(`/api/storybook/stories/${encodeURIComponent(storyId)}`);
}

export function createStorybookStory(input: {
  theme: string;
  child_name: string;
  lesson?: string;
}): Promise<Story> {
  return request<Story>('/api/storybook/stories', { method: 'POST', ...jsonBody(input) });
}

export function updateStorybookStory(
  storyId: string,
  patch: { title?: string; lines?: string[] },
): Promise<Story> {
  return request<Story>(`/api/storybook/stories/${encodeURIComponent(storyId)}`, {
    method: 'PUT',
    ...jsonBody(patch),
  });
}

export function narrateStorybookStory(
  storyId: string,
  language = 'en',
): Promise<StoryNarration> {
  return request<StoryNarration>(`/api/storybook/stories/${encodeURIComponent(storyId)}/narrate`, {
    method: 'POST',
    ...jsonBody({ language }),
  });
}

export function attachStorybookAmbience(
  storyId: string,
  soundId: string,
): Promise<Story> {
  return request<Story>(
    `/api/storybook/stories/${encodeURIComponent(storyId)}/ambience`,
    { method: 'POST', ...jsonBody({ sound_id: soundId }) },
  );
}

export function clearStorybookAmbience(storyId: string): Promise<Story> {
  return request<Story>(
    `/api/storybook/stories/${encodeURIComponent(storyId)}/ambience`,
    { method: 'DELETE' },
  );
}

export function storybookIllustrationUrl(storyId: string): string {
  return `/api/storybook/stories/${encodeURIComponent(storyId)}/illustration`;
}

export function storybookExportUrl(storyId: string, format: string): string {
  return `/api/storybook/stories/${encodeURIComponent(storyId)}/export?format=${encodeURIComponent(format)}`;
}

export function downloadStorybookExport(
  storyId: string,
  format: 'html' | 'pdf' | 'zip',
): Promise<{ blob: Blob; filename: string }> {
  return downloadFile(
    storybookExportUrl(storyId, format),
    undefined,
    `story.${format === 'zip' ? 'zip' : format}`,
  );
}

/* ------------------------------------------------------------------ Docent */

export interface DocentPack {
  id: string;
  title: string;
  venue: string;
  curator_name: string;
  fictional_label: string;
  ai_disclosure: string;
  offline_lan: boolean;
}

export interface DocentItem {
  id: string;
  question: string;
  answer: string;
  source_title: string;
  source_url: string;
  curator_name: string;
  approved: boolean;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  edited_at?: string;
}

export interface DocentAnswer {
  pack_id: string;
  question: string;
  answered: boolean;
  answer: string;
  citations: {
    item_id: string;
    source_title: string;
    source_url: string;
    approved_by: string | null;
    question: string;
  }[];
  fictional_character_label: string;
  ai_disclosure: string;
  ai_label: string;
}

export interface DocentReport {
  pack_id: string;
  total_questions: number;
  unanswered: number;
  answered: number;
  coverage_percent: number;
  approved_items: number;
  total_items: number;
  top_questions: { question: string; count: number; answered: number }[];
  top_unanswered: { question: string; count: number }[];
}

export interface DocentEntry {
  pack_id: string;
  entry_path: string;
  entry_url: string;
  qr_payload: string;
  nfc_ndef_record: { tnf: number; type: string; payload: string };
  offline_lan: boolean;
  fictional_character_label: string;
  ai_label: string;
}

export function docentPack(): Promise<DocentPack> {
  return request<DocentPack>('/api/docent/pack');
}

export function updateDocentPack(patch: Partial<Pick<DocentPack, 'title' | 'venue' | 'curator_name'>>): Promise<DocentPack> {
  return request<DocentPack>('/api/docent/pack', { method: 'PUT', ...jsonBody(patch) });
}

export function docentCorpus(approvedOnly = false): Promise<{ items: DocentItem[] }> {
  return request<{ items: DocentItem[] }>(
    `/api/docent/corpus${approvedOnly ? '?approved_only=true' : ''}`,
  );
}

export function addDocentItem(input: {
  question: string;
  answer: string;
  source_title: string;
  source_url?: string;
  curator_name: string;
  approved?: boolean;
}): Promise<DocentItem> {
  return request<DocentItem>('/api/docent/corpus', { method: 'POST', ...jsonBody(input) });
}

export function updateDocentItem(
  itemId: string,
  patch: Partial<Pick<DocentItem, 'question' | 'answer' | 'source_title' | 'source_url'>>,
): Promise<DocentItem> {
  return request<DocentItem>(`/api/docent/corpus/${encodeURIComponent(itemId)}`, {
    method: 'PUT',
    ...jsonBody(patch),
  });
}

export function approveDocentItem(itemId: string, curatorName: string): Promise<DocentItem> {
  return request<DocentItem>(`/api/docent/corpus/${encodeURIComponent(itemId)}/approve`, {
    method: 'POST',
    ...jsonBody({ curator_name: curatorName }),
  });
}

export function deleteDocentItem(itemId: string): Promise<void> {
  return request<void>(`/api/docent/corpus/${encodeURIComponent(itemId)}`, { method: 'DELETE' });
}

export function docentAsk(question: string): Promise<DocentAnswer> {
  return request<DocentAnswer>('/api/docent/ask', { method: 'POST', ...jsonBody({ question }) });
}

export function docentReport(): Promise<DocentReport> {
  return request<DocentReport>('/api/docent/report');
}

export function docentTransparency(): Promise<Record<string, unknown>> {
  return request<Record<string, unknown>>('/api/docent/transparency');
}

export function docentEntry(studioUrl = ''): Promise<DocentEntry> {
  const query = studioUrl ? `?studio_url=${encodeURIComponent(studioUrl)}` : '';
  return request<DocentEntry>(`/api/docent/entry${query}`);
}

/* ------------------------------------------------------------------ Reminiscence (care settings) */

export interface ReminiscenceTheme {
  id: string;
  title: string;
  prompts: string[];
  music_hint: string;
}

export interface ReminiscenceSettings {
  transcript_retention: boolean;
  staff_name: string;
}

export interface ReminiscenceSession {
  id: string;
  theme: string;
  created_at: string;
  staff_name: string;
  handoff: {
    to: string;
    summary: string;
    camera_recording: boolean;
    retention: string;
    follow_up: string;
    notes?: string | null;
    notes_stored?: boolean;
  };
  stats: Record<string, unknown>;
  transcript_retained: boolean;
  transcript_preview: string | null;
  photo_present: boolean;
  music_title?: string | null;
}

export interface ReminiscenceStats {
  sessions_total: number;
  themes: Record<string, number>;
  transcripts_retained: number;
  photos_processed: number;
  music_sessions: number;
  camera_recordings: number;
}

export function reminiscenceThemes(): Promise<{ themes: ReminiscenceTheme[] }> {
  return request<{ themes: ReminiscenceTheme[] }>('/api/reminiscence/themes');
}

export function reminiscenceSettings(): Promise<ReminiscenceSettings> {
  return request<ReminiscenceSettings>('/api/reminiscence/settings');
}

export function updateReminiscenceSettings(
  patch: Partial<ReminiscenceSettings>,
): Promise<ReminiscenceSettings> {
  return request<ReminiscenceSettings>('/api/reminiscence/settings', {
    method: 'PUT',
    ...jsonBody(patch),
  });
}

export function reminiscenceSessions(): Promise<{ sessions: ReminiscenceSession[] }> {
  return request<{ sessions: ReminiscenceSession[] }>('/api/reminiscence/sessions');
}

export function reminiscenceStats(): Promise<ReminiscenceStats> {
  return request<ReminiscenceStats>('/api/reminiscence/stats');
}

export function createReminiscenceSession(input: {
  theme: string;
  staff_name?: string;
  transcript?: string;
  music_title?: string;
  handoff_notes?: string;
  photo?: File | null;
}): Promise<ReminiscenceSession> {
  const form = new FormData();
  form.append('theme', input.theme);
  if (input.staff_name) form.append('staff_name', input.staff_name);
  if (input.transcript) form.append('transcript', input.transcript);
  if (input.music_title) form.append('music_title', input.music_title);
  if (input.handoff_notes) form.append('handoff_notes', input.handoff_notes);
  if (input.photo) form.append('photo', input.photo, input.photo.name);
  return request<ReminiscenceSession>('/api/reminiscence/sessions', { method: 'POST', body: form });
}

/* ------------------------------------------------------ Creator studios: Dub, Lesson, Podcast */

export interface DubLanguage {
  id: string;
  title: string;
}

export interface DubJob {
  id: string;
  title: string;
  source_language: string;
  source_language_title: string;
  target_language: string;
  target_language_title: string;
  original_script: string;
  dub_script: string;
  translation_mode: 'llm' | 'demo' | string;
  note: string;
  voice_id: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export function dubLanguages(): Promise<{ languages: DubLanguage[] }> {
  return request<{ languages: DubLanguage[] }>('/api/dub/languages');
}

export function dubJobs(): Promise<{ jobs: DubJob[] }> {
  return request<{ jobs: DubJob[] }>('/api/dub/jobs');
}

export function createDubJob(input: {
  title?: string;
  source_language: string;
  target_language: string;
  script: string;
  voice_id?: string;
}): Promise<DubJob> {
  return request<DubJob>('/api/dub/jobs', { method: 'POST', ...jsonBody(input) });
}

export function updateDubJob(
  jobId: string,
  patch: { title?: string; dub_script?: string; voice_id?: string },
): Promise<DubJob> {
  return request<DubJob>(`/api/dub/jobs/${encodeURIComponent(jobId)}`, {
    method: 'PUT',
    ...jsonBody(patch),
  });
}

export function deleteDubJob(jobId: string): Promise<void> {
  return request<void>(`/api/dub/jobs/${encodeURIComponent(jobId)}`, { method: 'DELETE' });
}

export function transcribeDubMedia(
  file: File,
): Promise<{ script: string; language: string; duration_seconds?: number | null }> {
  const form = new FormData();
  form.append('file', file, file.name);
  return request<{ script: string; language: string; duration_seconds?: number | null }>(
    '/api/dub/transcribe',
    { method: 'POST', body: form },
  );
}

export interface LessonSection {
  heading: string;
  body: string;
}

export interface LessonQuizQuestion {
  question: string;
  options: string[];
  answer_index: number;
  explanation: string;
}

export interface Lesson {
  id: string;
  topic: string;
  title: string;
  level: string;
  notes: string;
  source: 'llm' | 'demo' | string;
  summary: string;
  sections: LessonSection[];
  key_points: string[];
  quiz: LessonQuizQuestion[];
  practice_task: string;
  narration_script: string;
  created_at: string;
  updated_at: string;
}

export function lessons(): Promise<{ lessons: Lesson[] }> {
  return request<{ lessons: Lesson[] }>('/api/lessons');
}

export function createLesson(input: {
  topic: string;
  level: string;
  notes?: string;
}): Promise<Lesson> {
  return request<Lesson>('/api/lessons', { method: 'POST', ...jsonBody(input) });
}

export function lesson(lessonId: string): Promise<Lesson> {
  return request<Lesson>(`/api/lessons/${encodeURIComponent(lessonId)}`);
}

export function deleteLesson(lessonId: string): Promise<void> {
  return request<void>(`/api/lessons/${encodeURIComponent(lessonId)}`, { method: 'DELETE' });
}

export interface PodcastTurn {
  id: string;
  role: 'host' | 'guest';
  text: string;
  created_at: string;
}

export interface PodcastClip {
  quote: string;
  why: string;
}

export interface PodcastScribeTurn {
  order: number;
  speaker: string;
  text: string;
}

export interface PodcastScribeChapter {
  order: number;
  title: string;
  start_turn: number;
  end_turn: number;
  summary: string;
}

export interface PodcastScribe {
  turns: PodcastScribeTurn[];
  speakers: string[];
  chapters: PodcastScribeChapter[];
  label: string;
  note: string;
  speaker_count?: number;
  created_at?: string;
}

export interface PodcastEpisode {
  id: string;
  title: string;
  topic: string;
  host_name: string;
  guest_name: string;
  persona_id: string;
  status: 'in_progress' | 'ready' | string;
  turns: PodcastTurn[];
  summary: string;
  show_notes: string[];
  clips: PodcastClip[];
  scribe?: PodcastScribe | null;
  created_at: string;
  updated_at: string;
}

export function podcastEpisodes(): Promise<{ episodes: PodcastEpisode[] }> {
  return request<{ episodes: PodcastEpisode[] }>('/api/podcast/episodes');
}

export function createPodcastEpisode(input: {
  topic: string;
  host_name?: string;
  guest_name?: string;
  persona_id?: string;
}): Promise<PodcastEpisode> {
  return request<PodcastEpisode>('/api/podcast/episodes', { method: 'POST', ...jsonBody(input) });
}

export function podcastEpisode(episodeId: string): Promise<PodcastEpisode> {
  return request<PodcastEpisode>(`/api/podcast/episodes/${encodeURIComponent(episodeId)}`);
}

export function addPodcastTurn(episodeId: string, text: string): Promise<PodcastEpisode> {
  return request<PodcastEpisode>(
    `/api/podcast/episodes/${encodeURIComponent(episodeId)}/turns`,
    { method: 'POST', ...jsonBody({ text }) },
  );
}

export function finishPodcastEpisode(episodeId: string): Promise<PodcastEpisode> {
  return request<PodcastEpisode>(
    `/api/podcast/episodes/${encodeURIComponent(episodeId)}/finish`,
    { method: 'POST' },
  );
}

export function scribePodcastEpisode(episodeId: string): Promise<PodcastEpisode> {
  return request<PodcastEpisode>(
    `/api/podcast/episodes/${encodeURIComponent(episodeId)}/scribe`,
    { method: 'POST' },
  );
}

export function deletePodcastEpisode(episodeId: string): Promise<void> {
  return request<void>(`/api/podcast/episodes/${encodeURIComponent(episodeId)}`, {
    method: 'DELETE',
  });
}
