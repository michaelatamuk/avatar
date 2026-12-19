import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { installStudioApiMock } from './mockApi';

test.beforeEach(async ({ page }) => {
  await installStudioApiMock(page);
});

test('new shell boots home with navigation and no legacy studio toolbar', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Say hi to your persona.' }),
  ).toBeVisible();
  await expect(page.locator('aside.ui-sidebar')).toBeAttached();
  await expect(page.locator('header.stage-header')).toHaveCount(0);
  for (const label of ['Studio menu', 'Room options', 'Edit persona', 'Channels', 'Audit', 'Share']) {
    await expect(page.getByRole('button', { name: label, exact: true })).toHaveCount(0);
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

test('new shell home and talk have no automated WCAG A/AA violations', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Say hi to your persona.' }),
  ).toBeVisible();
  await page.waitForTimeout(350);
  const home = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(home.violations).toEqual([]);

  await page.goto('/chat');
  await expect(page.getByLabel('Message Nova')).toBeVisible();
  await page.waitForTimeout(350);
  const talk = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(talk.violations).toEqual([]);
});

test('sidebar opens studios and library inside the new shell', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', 'desktop sidebar flow');
  await page.goto('/');
  await page.getByRole('complementary', { name: 'Studio navigation' }).getByRole('link', { name: 'Studios' }).click();
  await expect(page).toHaveURL(/\/studios$/);
  await expect(page.getByRole('heading', { name: 'Longer projects, one shelf' })).toBeVisible();
  await page.getByRole('complementary', { name: 'Studio navigation' }).getByRole('link', { name: 'Other tools' }).click();
  await expect(page).toHaveURL(/\/tools$/);
  await page.getByRole('link', { name: 'Open Library' }).click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(page.getByRole('heading', { level: 1, name: /The archive/ })).toBeVisible();
});

test('talk composer sends a text turn and keeps the composer in view', async ({ page }) => {
  await page.goto('/chat');
  const composer = page.getByLabel('Message Nova');
  await expect(composer).toBeVisible();
  await composer.fill('Hello Nova');
  await composer.press('Enter');
  await expect(page.locator('.message-user .message-content').last()).toHaveText('Hello Nova');
  await expect(page.locator('.message-assistant .message-content').last()).toHaveText(
    'Hello from the demo studio.',
  );
  await expect(composer).toBeInViewport();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

test('studios shelf opens the Memoir book shelf', async ({ page }) => {
  await page.goto('/studios');
  await expect(page.getByRole('heading', { name: 'Longer projects, one shelf' })).toBeVisible();
  await page.getByRole('link', { name: 'Open Memoir Studio' }).click();
  await expect(page).toHaveURL(/\/studios\/memoir$/);
  await expect(page.getByRole('heading', { name: 'Your memoir book' })).toBeVisible();
});

test('model indicator opens Models & device and explains what leaves this machine', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: /On this device/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Model & connections' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Built-in demo model')).toBeVisible();
  await expect(dialog.getByText(/Demo replies are generated inside your studio/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('deep links load app routes, /studio redirects Home and unknown paths show NotFound', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Say hi to your persona.' }),
  ).toBeVisible();

  await page.goto('/practice');
  await expect(
    page.getByRole('heading', { name: 'What are you getting ready for?' }),
  ).toBeVisible();

  await page.goto('/personas/persona-nova');
  await expect(page.getByRole('heading', { level: 1, name: 'Nova · Companion' })).toBeVisible();

  await page.goto('/studio');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Say hi to your persona.' }),
  ).toBeVisible();

  await page.goto('/some-unknown-path');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to Home' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Say hi to your persona.' }),
  ).toBeVisible();
});

test('fresh install /welcome onboarding offers five choices and Practice opens the plan builder', async ({
  page,
}) => {
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'What do you want to do first?' })).toBeVisible();
  for (const label of ['Practice', 'Present', 'Ask', 'Memoir', 'Explore']) {
    await expect(page.getByText(label, { exact: true })).toBeVisible();
  }
  await expect(page.getByText(/You can try the others anytime/)).toBeVisible();
  await page.getByRole('link', { name: /Rehearse a conversation/ }).click();
  await expect(page).toHaveURL(/\/practice\?onboarding=practice$/);
  await expect(page.getByRole('heading', { name: 'What are you getting ready for?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start my first 5 minutes' })).toBeVisible();
  const storedFlag = await page.evaluate(() => window.localStorage.getItem('avatar.onboarding.v1.done'));
  expect(storedFlag).toBe('1');
});

test('onboarding paths open Present templates, Ask with a sample, Memoir consent and Talk', async ({
  page,
}) => {
  await page.goto('/welcome');
  await page.getByRole('link', { name: /Make a talking-head clip/ }).click();
  await expect(page).toHaveURL(/\/present\/new\?template=course-intro/);
  await expect(page.getByRole('heading', { level: 1, name: 'Turn a script into a talking head video' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Script' })).toHaveValue(/Welcome to the course/);

  await page.goto('/welcome');
  await page.getByRole('link', { name: /Ask your own documents/ }).click();
  await expect(page).toHaveURL(/\/ask\?onboarding=ask$/);
  await expect(page.getByLabel('Message Atlas')).toHaveValue('What does the course cover?');
  await expect(page.getByRole('button', { name: 'Add sample document' })).toBeVisible();

  await page.goto('/welcome');
  await page.getByRole('link', { name: /Keep a family story/ }).click();
  await expect(page).toHaveURL(/\/welcome\/memoir$/);
  await expect(page.getByRole('heading', { name: 'Your memories stay yours.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save my first memory' })).toBeDisabled();

  await page.goto('/welcome');
  await page.getByRole('link', { name: /Just talk to your persona/ }).click();
  await expect(page).toHaveURL(/\/talk\?onboarding=explore$/);
  await expect(page.getByRole('heading', { name: 'Nova is on stage' })).toBeVisible();
});

test('mobile: composer, bottom navigation and practice stay reachable', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'mobile-only flow');
  await page.goto('/chat');
  await expect(page.getByLabel('Message Nova')).toBeInViewport();
  await expect(page.locator('.ui-bottom-nav')).toBeVisible();
  await page.getByLabel('Message Nova').fill('Hello mobile');
  await page.getByLabel('Message Nova').press('Enter');
  await expect(page.locator('.message-assistant .message-content').last()).toHaveText(
    'Hello from the demo studio.',
  );
  await expect(page.locator('.message-assistant .message-content').last()).toBeInViewport();
  await page.locator('.ui-bottom-nav').getByRole('link', { name: 'Studios' }).click();
  await expect(page.getByRole('heading', { name: 'Longer projects, one shelf' })).toBeVisible();
  await page.getByRole('link', { name: 'Open Practice Studio' }).click();
  await expect(
    page.getByRole('heading', { name: 'What are you getting ready for?' }),
  ).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

test('home launchpad offers outcome cards, setup checklist and local status', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Say hi to your persona.' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Start a practice' })).toHaveAttribute(
    'href',
    '/practice',
  );
  await expect(page.getByRole('link', { name: 'Create a clip' })).toHaveAttribute('href', '/present');
  await expect(page.getByRole('link', { name: 'Ask a question' })).toHaveAttribute('href', '/ask');
  await expect(page.getByRole('link', { name: 'Play with Nova' }).first()).toHaveAttribute('href', '/talk');
  await expect(page.getByRole('link', { name: 'Make a talking clip' })).toHaveAttribute('href', '/present/new');
  await expect(page.getByText(/Finish setting up your studio/)).toBeVisible();
  await expect(page.getByRole('button', { name: /On this device/ })).toBeVisible();
  await expect(page.getByText(/Nova · Companion is active/)).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);

  await page.getByRole('link', { name: 'Start a practice' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'What are you getting ready for?' }),
  ).toBeVisible();
});

test('persona workspace tabs, memory sheet and consent gate', async ({ page }) => {
  await page.goto('/personas/persona-vera');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Vera · Speaking coach' }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Memory' }).click();
  await expect(page.getByText(/hasn’t saved anything yet/)).toBeVisible();
  await page.getByRole('button', { name: 'Vera remembers' }).click();
  const drawer = page.getByRole('dialog', { name: 'Vera remembers' });
  await expect(drawer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);

  await page.getByRole('tab', { name: 'Look & voice' }).click();
  await expect(page.getByRole('button', { name: 'Use this voice' })).toBeDisabled();
  await expect(
    page.getByRole('checkbox', { name: /I confirm this is my own voice/ }),
  ).not.toBeChecked();
  await page.getByText('What happens to my sample?').click();
  await expect(page.getByText(/never used to train models/)).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

test('practice flows from a goal through the room to scorecard feedback', async ({ page }) => {
  await page.goto('/practice');
  await expect(
    page.getByRole('heading', { level: 1, name: 'What are you getting ready for?' }),
  ).toBeVisible();
  await page.getByRole('button', { name: /Job interview/ }).click();
  await expect(page.getByText(/Plan · Job interview/)).toBeVisible();
  await expect(page.getByLabel("Who's helping?")).toHaveValue('persona-vera');
  await page.getByLabel('Role, topic or situation (optional)').fill('Product trainer interview');
  await page.getByLabel('Thinking on the spot').check();
  await page.getByRole('button', { name: 'Start my first 5 minutes' }).click();

  await expect(page).toHaveURL(/\/practice\/s\/conv-1$/);
  await expect(page.getByText('Tell me about yourself.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Vera' })).toBeVisible();
  const composer = page.getByLabel('Message Vera');
  for (const answer of ['I led a migration.', 'It cut costs by 20%.', 'We shipped it in a quarter.']) {
    await composer.fill(answer);
    await composer.press('Enter');
    await expect(page.locator('.message-user .message-content').last()).toHaveText(answer);
  }
  await expect(
    page.getByText(/You’ve had a few turns\. Ready to see what worked/),
  ).toBeVisible();
  await page.locator('.coach-inline-prompt').getByRole('button', { name: 'End & get feedback' }).click();

  await expect(page).toHaveURL(/\/practice\/s\/conv-1\/review$/);
  await expect(page.getByRole('heading', { name: /getting clearer/ })).toBeVisible();
  await expect(page.getByText('3.8 / 5')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ask Vera about this' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Turn into clip script' })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

test('present flows from a template through preview and render to the clip result', async ({ page }) => {
  await page.goto('/present');
  await expect(
    page.getByRole('heading', { level: 1, name: /Turn a script into a talking head video/ }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: /Course intro/ }).first()).toBeVisible();
  await page.getByRole('link', { name: 'New clip' }).click();
  await expect(page).toHaveURL(/\/present\/new\?template=course-intro$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Turn a script into a talking head video' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Script' })).toHaveValue(/Welcome to the course/);
  await page.getByLabel('Brief').fill('A short course intro');
  await page.getByRole('button', { name: 'Draft my script' }).click();
  await expect(page.getByRole('textbox', { name: 'Script' })).toHaveValue(/Welcome to the course/);
  await page.getByRole('button', { name: /Next: Presenter/ }).click();
  await expect(page.getByRole('heading', { name: 'Who is on camera, and how?' })).toBeVisible();
  await page.getByRole('button', { name: /Next: Preview/ }).click();
  await expect(page.getByRole('heading', { name: 'Check the shot, then render.' })).toBeVisible();
  await page.getByRole('button', { name: 'Preview 3 seconds' }).click();
  await expect(page.getByLabel('Lyra 3-second presenter preview')).toBeVisible();
  await page.getByRole('button', { name: 'Render full clip' }).click();
  await expect(page.getByRole('link', { name: /Open clip/ })).toBeVisible();
  await page.getByRole('link', { name: /Open clip/ }).click();
  await expect(page).toHaveURL(/\/present\/job-1$/);
  await expect(page.getByRole('heading', { level: 1, name: /Welcome to the course/ })).toBeVisible();
  await page.getByRole('button', { name: 'Verify provenance' }).click();
  const provenance = page.getByRole('dialog', { name: 'Verify provenance' });
  await expect(provenance).toBeVisible();
  await expect(provenance.getByText('wm-1')).toBeVisible();
  await page.keyboard.press('Escape');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

test('ask shows the reading room, general threads and mobile documents sheet', async ({ page }, testInfo) => {
  await page.goto('/ask');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Ask your own documents.' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: /No documents yet/ })).toBeVisible();
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: /Documents \(0\)/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Documents' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText('Your documents')).toBeVisible();
    await page.keyboard.press('Escape');
  } else {
    await expect(page.getByRole('complementary', { name: 'Documents' })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Ask without documents' }).last().click();
  await expect(page.getByText('Not from your files').first()).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Ask your own documents.' })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

test('library, settings and labs render inside the shell on desktop and mobile', async ({ page }) => {
  await page.goto('/library?tab=clips');
  await expect(page.getByRole('heading', { level: 1, name: /The archive/ })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Clips' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Reminders' }).click();
  await expect(page.getByRole('button', { name: 'Create reminder' })).toBeVisible();
  await page.getByRole('tab', { name: 'Receipts' }).click();
  await expect(page.getByRole('link', { name: /Security & audit/ })).toBeVisible();
  let overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);

  await page.goto('/settings/models');
  await expect(page.getByRole('heading', { name: 'Model & connections' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Settings sections' })).toBeVisible();
  await page.getByRole('button', { name: 'Care', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Replies aloud, gentle breaks/ })).toBeVisible();
  await page.getByRole('button', { name: 'Data & privacy' }).click();
  await expect(page.getByRole('heading', { name: 'What is stored, and what to forget' })).toBeVisible();
  await page.getByRole('button', { name: 'Local insights' }).click();
  await expect(page.getByRole('heading', { name: 'Private analytics for your own studio' })).toBeVisible();
  overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);

  await page.goto('/verify');
  await expect(page.getByRole('heading', { level: 1, name: 'Check an Avatar export' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open studio' })).toBeVisible();

  await page.goto('/labs');
  await expect(page.getByRole('heading', { level: 1, name: /Connect what you actually run/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'MCP connectors' })).toBeVisible();
  await page.getByRole('tab', { name: 'Play & host' }).click();
  await expect(page.getByRole('heading', { name: 'Tabletop' })).toBeVisible();
  await expect(page.getByText('Contract only').first()).toBeVisible();
  overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

test('new living stage views pass automated WCAG A/AA checks', async ({ page }) => {
  test.setTimeout(90_000);
  for (const path of [
    '/',
    '/talk',
    '/practice',
    '/present',
    '/ask',
    '/library?tab=clips',
    '/settings/models',
    '/labs',
    '/welcome',
    '/studios',
    '/tools',
    '/studios/memoir',
    '/studios/memoir/legacy',
    '/studios/storybook',
    '/studios/dub',
    '/studios/lesson',
    '/studios/podcast',
    '/studios/docent',
    '/studios/care',
  ]) {
    await page.goto(path);
    await expect(page.getByRole('main')).toBeVisible();
    await page.waitForTimeout(350);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(results.violations, `WCAG violations on ${path}`).toEqual([]);
  }
});

test('mobile parity: core views have no horizontal scroll at 360, 390 and 430 px', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'mobile-only flow');
  test.setTimeout(120_000);
  const paths = [
    '/',
    '/talk',
    '/practice',
    '/present',
    '/ask',
    '/library',
    '/settings',
    '/labs',
    '/studios',
    '/tools',
    '/studios/memoir',
    '/studios/storybook',
    '/studios/dub',
    '/studios/lesson',
    '/studios/podcast',
    '/studios/docent',
    '/studios/care',
  ];
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of paths) {
      await page.goto(path);
      await expect(page.getByRole('main')).toBeVisible();
      await page.waitForTimeout(180);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `${path} at ${width}px`).toBeLessThanOrEqual(1);
      const navTargets = await page.evaluate(() =>
        [...document.querySelectorAll('.ui-bottom-nav-link')].map((link) => {
          const box = link.getBoundingClientRect();
          return { width: box.width, height: box.height };
        }),
      );
      for (const box of navTargets) {
        expect(box.width, `bottom nav target at ${width}px`).toBeGreaterThanOrEqual(40);
        expect(box.height, `bottom nav target at ${width}px`).toBeGreaterThanOrEqual(40);
      }
    }
  }
});

test.describe('narrow phone', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('composer and text field stay usable at 360px', async ({ page }) => {
    await page.goto('/chat');
    const composer = page.getByLabel('Message Nova');
    await expect(composer).toBeInViewport();
    await expect(page.locator('.ui-bottom-nav')).toBeVisible();
    const sizes = await composer.evaluate((element) => {
      const composerForm = element.closest('form');
      const field = element.getBoundingClientRect();
      const form = composerForm?.getBoundingClientRect();
      return {
        fieldWidth: field.width,
        formWidth: form?.width ?? 0,
        pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(sizes.pageOverflow).toBeLessThanOrEqual(1);
    expect(sizes.fieldWidth).toBeGreaterThan(240);
    expect(sizes.fieldWidth).toBeLessThanOrEqual(sizes.formWidth);
  });
});

test('memoir studio: type a chapter, open the player, create a family link and export', async ({
  page,
}) => {
  await page.goto('/studios/memoir');
  await expect(page.getByText('Your book starts with one story.')).toBeVisible();
  await page.getByRole('link', { name: 'Type instead' }).first().click();
  await expect(page).toHaveURL(/\/studios\/memoir\/record/);
  await page.getByLabel('Your memory').fill('We swam in the river every summer.');
  await page.getByRole('button', { name: 'Continue to review' }).click();
  await page.getByLabel('Chapter title').fill('The river');
  await page.getByRole('button', { name: 'Save chapter' }).click();
  await expect(page).toHaveURL(/\/studios\/memoir\/chapter-1$/);
  await expect(page.getByRole('heading', { name: 'The river' })).toBeVisible();
  await expect(page.getByText('Real recording (original voice)').first()).toBeVisible();
  await expect(page.getByText('We swam in the river every summer.')).toBeVisible();
  await expect(page.getByText(/Generated-in-style playback is hidden/)).toBeVisible();

  await page.getByRole('button', { name: 'Create family link' }).click();
  await expect(page.getByRole('link', { name: 'Open read-only page' })).toHaveAttribute(
    'href',
    '/share/shared-memoir',
  );

  await page.goto('/share/shared-memoir');
  await expect(page.getByRole('heading', { name: 'The river' })).toBeVisible();
  await expect(page.getByText('Real recording (original voice)').first()).toBeVisible();
  await expect(page.getByText('AI-generated content')).toHaveCount(0);

  await page.goto('/studios/memoir');
  await expect(page.getByText('The river')).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Audiobook pack (ZIP)' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('memoir-pack.zip');
});

test('memoir legacy wizard defaults posthumous playback to off and confirms save', async ({ page }) => {
  await page.goto('/studios/memoir/legacy');
  await expect(page.getByRole('heading', { name: 'What each choice means' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /Allow posthumous playback/ })).not.toBeChecked();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Executor name').fill('Sam');
  await page.getByLabel('Executor contact').fill('sam@example.test');
  await page.getByRole('button', { name: 'Review' }).click();
  await expect(page.getByRole('button', { name: 'Save legacy settings' })).toBeDisabled();
  await page.getByRole('checkbox', { name: /I have read the consequences/ }).check();
  await page.getByRole('button', { name: 'Save legacy settings' }).click();
  await expect(page.getByText(/Legacy settings saved/)).toBeVisible();
});

test('storybook studio: parent voice consent, story draft, narration and offline copy', async ({
  page,
}) => {
  await page.goto('/studios/storybook');
  await expect(page.getByRole('heading', { name: 'Bedtime stories in a parent voice' })).toBeVisible();
  await expect(page.getByText(/Child faces and voices are never cloned/)).toBeVisible();
  await page
    .getByLabel('Upload about one minute of clear speech')
    .setInputFiles({ name: 'parent.wav', mimeType: 'audio/wav', buffer: Buffer.from('wav-sample') });
  await page.getByRole('checkbox', { name: /I consent to using my recorded voice locally/ }).check();
  await page.getByRole('button', { name: 'Save parent voice' }).click();
  await expect(page.getByText('Parent voice saved for local narration.')).toBeVisible();
  await page.getByLabel('Child\'s name (optional, illustration only)').fill('Mia');
  await page.getByLabel('Value to practise').fill('brave steps');
  await page.getByRole('button', { name: 'Create story draft' }).click();
  await expect(page.getByRole('button', { name: /Mia and the Bedtime Story/ })).toBeVisible();
  await page.getByRole('button', { name: 'Listen' }).click();
  await expect(page.getByLabel('Mia and the Bedtime Story narration')).toBeVisible();
  await expect(page.getByText(/AI-generated narration in the consented parent voice/)).toBeVisible();
  await page.getByRole('button', { name: 'Save offline copy' }).click();
  await expect(page.getByText(/Saved an offline copy/)).toBeVisible();
});

test('docent curator desk approves entries, previews answers, builds the entry kit and shows coverage', async ({
  page,
}) => {
  const context = page.context();
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/studios/docent');
  await expect(page.getByText('Fictional AI docent - not real staff or a real person').first()).toBeVisible();
  await expect(page.getByText('1 pending')).toBeVisible();
  const pending = page.getByRole('region', { name: 'To curate' });
  await pending.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('2 live answers')).toBeVisible();
  const preview = page.getByRole('region', { name: 'Preview visitor answer' });
  await preview.getByLabel('Visitor question').fill('When was the tower built?');
  await preview.getByRole('button', { name: 'Ask the docent' }).click();
  await expect(preview.getByText('The tower was built in 1890.')).toBeVisible();
  await expect(preview.getByText(/Source:/)).toBeVisible();
  await expect(page.getByText('75%')).toBeVisible();
  const kit = page.getByRole('region', { name: 'Entry kit' });
  await kit.getByRole('button', { name: 'Build entry kit' }).click();
  await expect(kit.getByRole('link', { name: 'Test on this device' })).toBeVisible();
  await kit.getByRole('button', { name: 'Copy NFC payload' }).click();
  await expect(kit.getByRole('button', { name: 'Copied' })).toBeVisible();
  await expect(kit.getByAltText('QR poster preview')).toBeVisible();
});

test('care session runner completes a camera-free session with a handoff card', async ({ page }) => {
  await page.goto('/studios/care');
  await expect(page.getByRole('heading', { name: 'Reminiscence session runner' })).toBeVisible();
  await expect(page.getByText('Camera recording: always off')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /Keep transcripts and handoff notes/ })).not.toBeChecked();
  await page.getByLabel('Staff member').fill('Nurse Lee');
  await page.getByLabel(/Handoff notes for the next carer/).fill('Calm mood');
  await page.getByRole('button', { name: 'Complete session & handoff' }).click();
  await expect(page.getByText(/Reminiscence session on Childhood/)).toBeVisible();
  await expect(page.getByText('Calm mood')).toBeVisible();
  await expect(page.getByText('Off (always off in this runner)')).toBeVisible();
});

test('photo clip: upload a photo, type one line, get a clip and see the ranked next steps', async ({
  page,
}) => {
  await page.goto('/present/quick');
  await expect(
    page.getByRole('heading', { name: 'Turn your photo into a talking clip.' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with this photo' })).toBeDisabled();
  await page.getByLabel('Choose your photo').setInputFiles({
    name: 'me.png',
    mimeType: 'image/png',
    buffer: Buffer.from('png-bytes'),
  });
  await expect(page.getByAltText('Your photo preview')).toBeVisible();
  await page.getByRole('button', { name: 'Continue with this photo' }).click();
  await page.getByLabel('One line to say').fill('Hello from my photo');
  await page.getByLabel('Frame').selectOption('16:9');
  await page.getByRole('button', { name: 'Create my clip' }).click();
  await expect(page).toHaveURL(/\/present\/job-1\?quick=1$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Hello from my photo' })).toBeVisible();
  const shelf = page.getByRole('region', { name: 'Try next' });
  await expect(shelf).toBeVisible();
  await expect(shelf.getByRole('listitem')).toHaveCount(10);
  await expect(shelf.getByRole('link', { name: /Add your voice/ })).toHaveAttribute(
    'href',
    '/personas/persona-new/look',
  );
  await expect(shelf.getByText('Suggested next')).toBeVisible();
  await expect(shelf.getByRole('link', { name: /Start a live call/ })).toHaveAttribute('href', '/talk');
  await expect(shelf.getByRole('link', { name: /Record a memory/ })).toHaveAttribute(
    'href',
    '/studios/memoir',
  );
});

test('welcome puts the photo clip first and keeps the other goal paths', async ({ page }) => {
  await page.goto('/welcome');
  const cards = page.locator('.welcome-choice-card');
  await expect(cards.first()).toHaveAttribute('href', '/present/quick');
  await expect(cards.first()).toContainText('Make a talking clip from your photo');
  await expect(page.getByRole('link', { name: /Rehearse a conversation/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Make a talking-head clip/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Ask your own documents/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Keep a family story/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Just talk to your persona/ })).toBeVisible();
});

test('home puts the photo clip first and keeps all other launchpad links', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Say hi to your persona.' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Make a clip from my photo' })).toHaveAttribute(
    'href',
    '/present/quick',
  );
  await expect(page.getByRole('link', { name: 'Play with Nova' }).first()).toHaveAttribute('href', '/talk');
  await expect(page.getByRole('link', { name: 'Start a practice' })).toHaveAttribute('href', '/practice');
  await expect(page.getByRole('link', { name: 'Ask a question' })).toHaveAttribute('href', '/ask');
  await expect(page.getByRole('link', { name: 'Make a talking clip' })).toHaveAttribute('href', '/present/new');
});

test('visual snapshots: Home, Present studio, Practice room and Ask', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole('heading', { level: 1, name: 'Say hi to your persona.' })).toBeVisible();
  await expect(page).toHaveScreenshot('home.png', { animations: 'disabled', maxDiffPixelRatio: 0.03 });

  await page.goto('/present/new?template=course-intro');
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole('heading', { level: 1, name: 'Turn a script into a talking head video' })).toBeVisible();
  await expect(page).toHaveScreenshot('present-studio.png', { animations: 'disabled', maxDiffPixelRatio: 0.03 });

  await page.goto('/practice');
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole('button', { name: /Job interview/ }).click();
  await page.getByRole('button', { name: 'Start my first 5 minutes' }).click();
  await expect(page).toHaveURL(/\/practice\/s\/conv-1$/);
  await expect(page.getByText('Tell me about yourself.')).toBeVisible();
  await expect(page).toHaveScreenshot('practice-room.png', { animations: 'disabled', maxDiffPixelRatio: 0.03 });

  await page.goto('/ask');
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole('button', { name: 'Ask without documents' }).last().click();
  await expect(page.getByText('Not from your files').first()).toBeVisible();
  await expect(page).toHaveScreenshot('ask-answer.png', { animations: 'disabled', maxDiffPixelRatio: 0.03 });
});
