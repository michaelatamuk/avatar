import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page, type Route } from '@playwright/test';
import { installStudioApiMock } from './mockApi';

const OUT = join(process.cwd(), '..', 'docs', 'assets', 'readme');
const ASSETS = join(process.cwd(), '..', 'docs', 'assets');
const FIXTURES = join(process.cwd(), 'e2e', 'fixtures', 'readme');
const NOW = '2026-01-15T10:00:00Z';

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'desktop README screenshots only');
  test.skip(!process.env.CAPTURE_README, 'set CAPTURE_README=1 to refresh README screenshots');
  mkdirSync(OUT, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await installStudioApiMock(page);
  await page.route('**/api/voices', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        voices: [
          { id: 'aiden', name: 'Aiden — sunny, clear male', languages: ['en'], clone: false },
          { id: 'vivian', name: 'Vivian — bright, youthful female', languages: ['en'], clone: false },
        ],
        default_voice: 'aiden',
      }),
    }),
  );
});

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

function silentWav(seconds: number): Buffer {
  const sampleRate = 8000;
  const samples = sampleRate * seconds;
  const buffer = Buffer.alloc(44 + samples * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + samples * 2, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(samples * 2, 40);
  return buffer;
}

async function shot(page: Page, name: string) {
  await page.addStyleTag({
    content: '.demo-banner,[class*="toast"]{display:none!important}',
  });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(350);
  await page.screenshot({ path: join(OUT, name), type: 'jpeg', quality: 84, animations: 'disabled' });
}

async function scrollToY(page: Page, top: number) {
  await page.evaluate((value) => {
    document.documentElement.style.scrollBehavior = 'auto';
    window.scrollTo(0, Math.max(0, value));
  }, top);
  await page.waitForTimeout(120);
}

async function seekAudio(page: Page, seconds: number) {
  await page.evaluate(async (target) => {
    const audio = document.querySelector('audio');
    if (!audio) return;
    await new Promise<void>((resolve) => {
      if (audio.readyState >= 1) resolve();
      else {
        audio.addEventListener('loadedmetadata', () => resolve(), { once: true });
        window.setTimeout(() => resolve(), 2000);
      }
    });
    audio.currentTime = target;
    await new Promise<void>((resolve) => {
      audio.addEventListener('timeupdate', () => resolve(), { once: true });
      window.setTimeout(() => resolve(), 400);
    });
  }, seconds);
}

test('capture README screenshots', async ({ page }) => {
  const photoBytes = readFileSync(join(FIXTURES, 'clip-photo.jpg'));
  const sampleVideo = readFileSync(join(ASSETS, 'video-reply-demo.mp4'));

  // --- Hero: photo clip form ------------------------------------------------
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Turn your photo into a talking clip.' })).toBeVisible();
  await page.getByLabel('Choose your photo').setInputFiles({
    name: 'me.jpg',
    mimeType: 'image/jpeg',
    buffer: photoBytes,
  });
  await page.getByLabel('One line to say').fill('Hi! I just made my first talking clip.');
  await shot(page, '02-photo-clip-form.jpg');

  // --- Core Avatar: Home ----------------------------------------------------
  await page.goto('/home');
  await expect(page.getByRole('heading', { level: 1, name: 'Say hi to your persona.' })).toBeVisible();
  await shot(page, '04-home.jpg');

  // --- Core Avatar: Present studio -----------------------------------------
  await page.goto('/present/new?template=course-intro');
  await expect(page.getByRole('heading', { level: 1, name: 'Turn a script into a talking head video' })).toBeVisible();
  await shot(page, '07-present-studio.jpg');

  // --- Studio: Practice review (curtain call) ------------------------------
  const previousSessions = [
    { id: 'prev-1', at: '2026-01-08T10:00:00Z', structure: 2, examples: 2 },
    { id: 'prev-2', at: '2026-01-10T10:00:00Z', structure: 3, examples: 3 },
    { id: 'prev-3', at: '2026-01-12T10:00:00Z', structure: 3, examples: 4 },
  ];
  const practiceScorecard = {
    scenario_id: 'interview',
    scenario_title: 'Job interview rehearsal',
    overall: 4.1,
    scores: [
      { criterion: 'Structure', score: 4, evidence: 'I led the migration from last year.' },
      { criterion: 'Examples', score: 4, evidence: 'I described the rollout and the numbers.' },
      { criterion: 'Clarity', score: 4, evidence: 'I kept each answer under two minutes.' },
      { criterion: 'Confidence', score: 4, evidence: 'I slowed down and held the pause.' },
    ],
    strengths: ['Clear structure', 'Specific examples with numbers'],
    improvements: ['Lead with the result first', 'Close by asking one thoughtful question'],
    next_drill: 'Tell me about a time you had to change a plan halfway through.',
    created_at: '2026-01-15T10:00:00Z',
  };
  const practiceScenario = {
    id: 'interview',
    title: 'Job interview rehearsal',
    description: 'Practise answering common interview questions with specific feedback.',
    level: 'B1',
    role: 'Hiring manager',
    rubric: [
      { id: 'structure', label: 'Structure', description: 'Clear, organised answers.' },
      { id: 'examples', label: 'Examples', description: 'Concrete evidence.' },
    ],
    starters: ['Tell me about yourself.'],
  };
  const practicePlan = {
    id: 'plan-1',
    persona_id: 'persona-vera',
    goal_id: 'goal-1',
    label: 'Interview confidence',
    scenario_id: 'interview',
    topic: 'Job interview',
    focus_areas: ['Structure', 'Examples'],
    total_sessions: 5,
    completed_session_ids: previousSessions.map((item) => item.id),
    completed_count: 3,
    status: 'active',
    due_date: null,
    confidence: 4,
    reflection: 'Lead with the result, then the story.',
    next_drill: practiceScorecard.next_drill,
    created_at: '2026-01-05T10:00:00Z',
    updated_at: NOW,
  };
  const coachSessions = [
    {
      id: 'session-current',
      persona_id: 'persona-vera',
      conversation_id: 'conv-1',
      scenario: practiceScenario,
      created_at: '2026-01-15T09:40:00Z',
      completed_at: NOW,
      scorecard: practiceScorecard,
    },
    ...previousSessions.map((item) => ({
      id: `session-${item.id}`,
      persona_id: 'persona-vera',
      conversation_id: item.id,
      scenario: practiceScenario,
      created_at: item.at,
      completed_at: item.at,
      scorecard: {
        ...practiceScorecard,
        overall: (item.structure + item.examples) / 2,
        scores: [
          { criterion: 'Structure', score: item.structure, evidence: 'Previous answer.' },
          { criterion: 'Examples', score: item.examples, evidence: 'Previous answer.' },
        ],
        created_at: item.at,
      },
    })),
  ];
  await page.route('**/api/coach/sessions', (route) => json(route, coachSessions));
  await page.route('**/api/coach/plans**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/coach/plans/plan-1/progress') {
      return json(route, {
        plan: practicePlan,
        completed_sessions: 3,
        completion_rate: 0.6,
        criteria_trend: {
          Structure: previousSessions.map((item) => ({
            conversation_id: item.id,
            score: item.structure,
            at: item.at,
          })),
          Examples: previousSessions.map((item) => ({
            conversation_id: item.id,
            score: item.examples,
            at: item.at,
          })),
        },
        confidence: 4,
        next_drill: practiceScorecard.next_drill,
      });
    }
    if (path === '/api/coach/plans') return json(route, [practicePlan]);
    return route.fallback();
  });
  await page.route('**/api/conversations/conv-1', (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    return json(route, {
      id: 'conv-1',
      persona_id: 'persona-vera',
      title: 'Job interview rehearsal',
      mode: 'coach',
      created_at: NOW,
      updated_at: NOW,
      messages: [
        { id: 'm1', conversation_id: 'conv-1', role: 'assistant', content: 'Tell me about yourself.', created_at: NOW },
        {
          id: 'm2',
          conversation_id: 'conv-1',
          role: 'user',
          content: 'I led the migration from last year, kept each answer under two minutes and shared the rollout numbers.',
          created_at: NOW,
        },
        { id: 'm3', conversation_id: 'conv-1', role: 'assistant', content: 'How did you handle a setback?', created_at: NOW },
        {
          id: 'm4',
          conversation_id: 'conv-1',
          role: 'user',
          content: 'I slowed down, held the pause and asked the team what they needed next.',
          created_at: NOW,
        },
      ],
    });
  });
  await page.goto('/practice/s/conv-1/review');
  await expect(page.getByRole('region', { name: 'Practice feedback' })).toBeVisible();
  await expect(page.getByText('Lead with the result first')).toBeVisible();
  await shot(page, 'studio-practice-review.jpg');

  // --- Studio: Storybook player (narrated story) ---------------------------
  const storyLines = [
    'Mia tiptoed past the sleeping moon and found one brave little star.',
    'The star was afraid of the dark, so Mia held it close.',
    '"One small step is still a step," she whispered.',
    'Together they climbed the velvet sky, one twinkle at a time.',
    'And when morning came, the star was brave enough to shine.',
  ];
  let cursor = 0;
  const narrationLines = storyLines.map((text) => {
    const start = cursor;
    const words = text.split(/\s+/).map((word, index) => {
      const startMs = start + index * 430;
      return { word, start_ms: startMs, end_ms: startMs + 430 };
    });
    cursor = start + text.split(/\s+/).length * 430;
    return { text, start_ms: start, end_ms: cursor, words };
  });
  const story = {
    id: 'story-1',
    title: 'Mia and the Brave Little Star',
    theme: 'courage',
    theme_title: 'Courage',
    child_name: 'Mia',
    lesson: 'Small steps count',
    lines: storyLines,
    created_at: NOW,
    illustration: {
      kind: 'illustrated_child_avatar',
      cloned_child_face: false,
      note: 'Abstract illustration generated locally; child photos are never accepted.',
    },
    narration: {
      id: 'narr-story-1',
      duration_ms: cursor,
      lines: narrationLines,
      label: 'AI-generated narration in the consented parent voice',
      audio_url: '/api/storybook/narrations/narr-story-1/audio',
    },
  };
  const illustration = readFileSync(join(FIXTURES, 'storybook-illustration.png'));
  const wav = silentWav(26);
  await page.route('**/api/storybook/voices', (route) =>
    json(route, {
      available: true,
      consent: true,
      voice_id: 'parent-1',
      bytes: 2048,
      created_at: NOW,
      attested: true,
    }),
  );
  await page.route('**/api/storybook/stories', (route) => json(route, { stories: [story] }));
  await page.route('**/api/storybook/stories/story-1/illustration', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: illustration }),
  );
  await page.route('**/api/storybook/narrations/narr-story-1/audio', (route) =>
    route.fulfill({ status: 200, contentType: 'audio/wav', body: wav }),
  );
  await page.goto('/studios/storybook');
  await expect(page.getByRole('article', { name: 'Story player' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mia and the Brave Little Star' })).toBeVisible();
  await seekAudio(page, 9.4);
  await scrollToY(page, 10_000);
  await shot(page, 'studio-storybook-player.jpg');

  // --- Studio: Curator Docent (grounded answer + entry kit) ----------------
  await page.goto('/studios/docent');
  await expect(page.getByRole('heading', { name: 'Curator desk' })).toBeVisible();
  const previewCard = page.locator('section[aria-label="Preview visitor answer"]');
  await previewCard.getByLabel('Visitor question').fill('When was the tower built?');
  await previewCard.getByRole('button', { name: 'Ask the docent' }).click();
  await expect(previewCard.locator('.docent-answer')).toContainText('The tower was built in 1890.');
  await scrollToY(page, 0);
  await shot(page, 'studio-docent-answer.jpg');

  // --- Studio: Memoir chapter (real recording + photo + family link) --------
  const memoirPhoto = readFileSync(join(FIXTURES, 'memoir-photo.jpg'));
  const memoirChapter = {
    id: 'chapter-1',
    prompt: 'What is your earliest memory of home?',
    title: 'The little yellow house by the river',
    order: 0,
    transcript:
      'We lived in a little yellow house by the river. Every summer evening Grandma would open the kitchen window and the whole garden smelled of warm tomatoes. I can still hear the screen door close behind me.',
    story: '',
    created_at: '2026-01-10T10:00:00Z',
    kind: 'real_recording',
    synthetic_answers: false,
    has_audio: true,
    duration_seconds: 182,
    transcript_status: 'transcribed',
    transcript_source: 'transcribed',
    photos: [
      {
        filename: 'river-house.jpg',
        content_type: 'image/jpeg',
        bytes: memoirPhoto.length,
        caption: 'Our little yellow house by the river, summer 1962',
        added_at: NOW,
        index: 0,
      },
    ],
  };
  await page.route('**/api/memoir/sessions/chapter-1', (route) =>
    json(route, memoirChapter),
  );
  const memoirWav = silentWav(182);
  await page.route('**/api/memoir/sessions/chapter-1/audio', (route) =>
    route.fulfill({ status: 200, contentType: 'audio/wav', body: memoirWav }),
  );
  await page.route('**/api/memoir/sessions/chapter-1/photos/0', (route) =>
    route.fulfill({ status: 200, contentType: 'image/jpeg', body: memoirPhoto }),
  );
  await page.route('**/api/shares**', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'GET' && url.pathname === '/api/shares') {
      return json(route, [
        {
          id: 'share-1',
          token: 'family-river',
          url: '/share/family-river',
          resource_type: 'memoir',
          resource_id: 'chapter-1',
          label: 'For the grandchildren',
          protected: true,
          expires_at: null,
          max_views: null,
          views: 3,
          revoked: false,
          created_at: NOW,
        },
      ]);
    }
    return route.fallback();
  });
  await page.goto('/studios/memoir/chapter-1');
  await expect(page.getByRole('heading', { name: 'The little yellow house by the river' })).toBeVisible();
  await expect(page.getByText('Real recording (original voice)').first()).toBeVisible();
  await seekAudio(page, 0);
  await shot(page, 'studio-memoir-chapter.jpg');
});
