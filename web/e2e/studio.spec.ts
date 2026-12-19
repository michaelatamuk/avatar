import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { installStudioApiMock } from './mockApi';

test.beforeEach(async ({ page }) => {
  await installStudioApiMock(page);
});

test('boots to the studio with a compact header and no admin toolbar', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Nova' })).toBeVisible();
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
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Nova' })).toBeVisible();
  const studio = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(studio.violations).toEqual([]);

  await page.getByRole('button', { name: 'Studio menu' }).click();
  await page.getByRole('menuitem', { name: 'Notes' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const modal = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(modal.violations).toEqual([]);
});

test('studio menu is grouped and opens existing tools', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Studio menu' }).click();
  const menu = page.getByRole('menu', { name: 'Studio menu' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Notes' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Audit log' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Local insights' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: /Avatar v0\.1\.0/ })).toBeDisabled();

  await menu.getByRole('menuitem', { name: 'Notes' }).click();
  await expect(page.getByRole('menu', { name: 'Studio menu' })).toHaveCount(0);
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Saved notes' })).toBeVisible();
});

test('room menu toggles Calm mode and Real talk with an explanation', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Room options' }).click();
  await page.getByRole('menuitem', { name: 'Turn Calm mode on' }).click();
  await expect(page.getByText(/Calm mode is on — the avatar picture and motion are hidden/)).toBeVisible();

  await page.getByRole('button', { name: 'Room options' }).click();
  await expect(page.getByRole('menuitem', { name: 'Turn Calm mode off' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Turn Real talk on' }).click();
  await expect(page.getByText(/Real talk is on — Nova will answer plainly/)).toBeVisible();
});

test('sends a text turn with one spoken-replies control', async ({ page }) => {
  await page.goto('/');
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
  await page.goto('/');
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: /Switch persona, current Nova/ }).click();
    await page
      .getByRole('dialog', { name: "Who's helping?" })
      .getByRole('button', { name: /Lyra/ })
      .click();
  } else {
    await page.locator('.persona-item').filter({ hasText: 'Lyra' }).click();
  }
  await expect(page.getByRole('heading', { level: 1, name: 'Lyra' })).toBeVisible();
  await page.getByRole('button', { name: /Presenter studio/ }).click();
  await expect(page.getByRole('heading', { name: 'Turn a script into a video' })).toBeVisible();
});

test('keeps the composer and menu in view without horizontal overflow', async ({ page }) => {
  await page.goto('/');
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
  await page.getByRole('button', { name: 'Demo model' }).click();
  const dialog = page.getByRole('dialog', { name: 'What leaves this machine?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Built-in demo model')).toBeVisible();
  await expect(dialog.getByText(/Demo replies are generated on this machine/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('deep links load app routes, /studio redirects Home and unknown paths show NotFound', async ({
  page,
}) => {
  await page.goto('/practice/s/demo/review');
  await expect(page.getByRole('heading', { level: 1, name: 'Nova' })).toBeVisible();

  await page.goto('/studio');
  await expect(page.getByRole('heading', { level: 1, name: 'Nova' })).toBeVisible();

  await page.goto('/some-unknown-path');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to Home' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Nova' })).toBeVisible();
});

test('fresh install starts with the goal-first welcome and Practice opens Vera', async ({
  page,
}) => {
  await installStudioApiMock(page, { welcomeDone: false });
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'What should your persona help you do first?' }),
  ).toBeVisible();
  await page.getByRole('button', { name: /Get ready for a real conversation/i }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Vera' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'What should your persona help you do first?' }),
  ).toHaveCount(0);
  const scenarioCard = page.locator('.scenario-card').filter({ hasText: 'Job interview rehearsal' });
  await expect(scenarioCard).toBeVisible();
  await expect(scenarioCard).toHaveClass(/is-focused/);
  const storedFlag = await page.evaluate(() => window.localStorage.getItem('avatar.welcome.v1.done'));
  expect(storedFlag).toBe('1');
});

test('mobile: cast sheet, recents, room menu and composer stay reachable', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'mobile-only flow');
  await page.goto('/');

  await expect(page.getByRole('button', { name: 'Recent conversations' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Switch persona, current Nova/ })).toBeVisible();

  await page.getByLabel('Message Nova').fill('Hello mobile');
  await page.getByLabel('Message Nova').press('Enter');
  await expect(page.locator('.message-assistant .message-content')).toHaveText(
    'Hello from the demo studio.',
  );
  await expect(page.locator('.message-assistant .message-content')).toBeInViewport();
  await expect(page.getByLabel('Message Nova')).toBeInViewport();
  await expect(page.locator('aside.rail')).toBeInViewport();
  await expect(page.locator('.mobile-presence-strip')).toBeInViewport();

  await page.getByRole('button', { name: /Switch persona, current Nova/ }).click();
  const cast = page.getByRole('dialog', { name: "Who's helping?" });
  await expect(cast).toBeVisible();
  await cast.getByRole('button', { name: /Vera/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Vera' })).toBeVisible();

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

test.describe('narrow phone', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('composer and text field stay usable at 360px', async ({ page }) => {
    await page.goto('/');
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
