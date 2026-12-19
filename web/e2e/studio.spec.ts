import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { installStudioApiMock } from './mockApi';

test.beforeEach(async ({ page }) => {
  await installStudioApiMock(page);
});

test('boots to the studio with a compact header and no admin toolbar', async ({ page }) => {
  await page.goto('/chat');
  await expect(page.getByRole('heading', { level: 1, name: 'Nova · Companion' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Studio menu' })).toBeVisible();

  for (const label of [
    'Edit persona',
    'Notes',
    'Audit',
    'Channels',
    'Privacy',
    'Tasks',
    'MCP',
    'Analytics',
    'Coach feedback',
    'Export',
    'Share',
  ]) {
    await expect(page.getByRole('button', { name: label, exact: true })).toHaveCount(0);
  }

  const headerBox = await page.locator('header.stage-header').boundingBox();
  expect(headerBox).not.toBeNull();
  expect(headerBox!.height).toBeLessThanOrEqual(64);
});

test('main studio and a modal have no automated WCAG A/AA violations', async ({ page }) => {
  await page.goto('/chat');
  await expect(page.getByRole('heading', { level: 1, name: 'Nova · Companion' })).toBeVisible();
  const studio = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(studio.violations).toEqual([]);

  await page.getByRole('button', { name: 'Studio menu' }).click();
  await page.getByRole('menuitem', { name: 'Share link' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const modal = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(modal.violations).toEqual([]);
});

test('studio menu is grouped and opens existing tools', async ({ page }) => {
  await page.goto('/chat');
  await page.getByRole('button', { name: 'Studio menu' }).click();
  const menu = page.getByRole('menu', { name: 'Studio menu' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Tasks & reminders' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Audit log' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Local insights' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: /Avatar v0\.1\.0/ })).toBeDisabled();

  await menu.getByRole('menuitem', { name: 'Tasks & reminders' }).click();
  await expect(page.getByRole('menu', { name: 'Studio menu' })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: /The archive/ })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Reminders' })).toHaveAttribute('aria-selected', 'true');
});

test('room menu toggles Calm mode and Real talk with an explanation', async ({ page }) => {
  await page.goto('/chat');
  await page.getByRole('button', { name: 'Room options' }).click();
  await page.getByRole('menuitem', { name: 'Turn Calm mode on' }).click();
  await expect(page.getByText(/Calm mode is on — the avatar picture and motion are hidden/)).toBeVisible();

  await page.getByRole('button', { name: 'Room options' }).click();
  await expect(page.getByRole('menuitem', { name: 'Turn Calm mode off' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Turn Real talk on' }).click();
  await expect(page.getByText(/Real talk is on - Nova answers plainly as an AI/)).toBeVisible();
});

test('sends a text turn with one spoken-replies control', async ({ page }) => {
  await page.goto('/chat');
  const composer = page.getByLabel('Message Nova');
  await expect(composer).toBeVisible();
  const voiceToggle = page.getByRole('button', { name: 'Spoken replies' });
  await expect(voiceToggle).toHaveAttribute('aria-pressed', 'true');

  await composer.fill('Hello Nova');
  await composer.press('Enter');
  await expect(page.locator('.message-user .message-content')).toHaveText('Hello Nova');
  await expect(page.locator('.message-assistant .message-content')).toHaveText(
    'Hello from the demo studio.',
  );
});

test('opens Presenter studio from the contextual header action', async ({ page }, testInfo) => {
  await page.goto('/chat');
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: /Switch persona, current Nova · Companion/ }).click();
    await page
      .getByRole('dialog', { name: "Who's helping?" })
      .getByRole('button', { name: /Lyra/ })
      .click();
  } else {
    await page.locator('.persona-item').filter({ hasText: 'Lyra' }).click();
  }
  await expect(page.getByRole('heading', { level: 1, name: 'Lyra · Presenter' })).toBeVisible();
  await page.getByRole('button', { name: /Presenter studio/ }).click();
  await expect(page.getByRole('heading', { name: 'Turn a script into a video' })).toBeVisible();
});

test('keeps the composer and menu in view without horizontal overflow', async ({ page }) => {
  await page.goto('/chat');
  await expect(page.getByLabel('Message Nova')).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Studio menu' })).toBeInViewport();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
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
  await expect(page.getByRole('heading', { level: 1, name: 'Turn a script into a video' })).toBeVisible();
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

test('mobile: cast sheet, recents, room menu and composer stay reachable', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'mobile-only flow');
  await page.goto('/chat');

  await expect(page.getByRole('button', { name: 'Recent conversations' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Switch persona, current Nova · Companion/ })).toBeVisible();

  await page.getByLabel('Message Nova').fill('Hello mobile');
  await page.getByLabel('Message Nova').press('Enter');
  await expect(page.locator('.message-assistant .message-content')).toHaveText(
    'Hello from the demo studio.',
  );
  await expect(page.locator('.message-assistant .message-content')).toBeInViewport();
  await expect(page.getByLabel('Message Nova')).toBeInViewport();
  await expect(page.locator('aside.rail')).toBeInViewport();
  await expect(page.locator('.mobile-presence-strip')).toBeInViewport();

  await page.getByRole('button', { name: /Switch persona, current Nova · Companion/ }).click();
  const cast = page.getByRole('dialog', { name: "Who's helping?" });
  await expect(cast).toBeVisible();
  await cast.getByRole('button', { name: /Vera/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Vera · Speaking coach' })).toBeVisible();

  await page.getByRole('button', { name: 'Recent conversations' }).click();
  const recents = page.getByRole('dialog', { name: 'Recent conversations' });
  await expect(recents).toBeVisible();
  await recents.getByRole('button', { name: /New conversation/ }).click();
  await expect(page.getByRole('dialog', { name: 'Recent conversations' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Room options' }).click();
  await expect(page.getByRole('menu', { name: 'Room options' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Studio menu' }).click();
  await expect(page.getByRole('menu', { name: 'Studio menu' })).toBeVisible();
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
    page.getByRole('heading', { level: 1, name: /Turn a script into a talking-head clip/ }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: /Course intro/ }).first()).toBeVisible();
  await page.getByRole('link', { name: 'New clip' }).click();
  await expect(page).toHaveURL(/\/present\/new\?template=course-intro$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Turn a script into a video' })).toBeVisible();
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
  for (const path of ['/', '/talk', '/practice', '/present', '/ask', '/library?tab=clips', '/settings/models', '/labs']) {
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
  const paths = ['/', '/talk', '/practice', '/present', '/ask', '/library', '/settings', '/labs'];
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
    await expect(page.getByRole('button', { name: 'Studio menu' })).toBeInViewport();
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
