import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { installStudioApiMock } from './mockApi';

const OUT = join(process.cwd(), '..', 'docs', 'assets', 'readme');

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'desktop README screenshots only');
  test.skip(!process.env.CAPTURE_README, 'set CAPTURE_README=1 to refresh README screenshots');
  mkdirSync(OUT, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await installStudioApiMock(page);
});

async function shot(page: import('@playwright/test').Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(350);
  await page.screenshot({ path: join(OUT, name), type: 'jpeg', quality: 84, animations: 'disabled' });
}

test('capture README screenshots', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Turn your photo into a talking clip.' })).toBeVisible();
  await shot(page, '01-start.jpg');

  await page.getByLabel('Choose your photo').setInputFiles({
    name: 'me.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('photo-bytes'),
  });
  await page.getByLabel('One line to say').fill('Hi! I just made my first talking clip.');
  await shot(page, '02-photo-clip-form.jpg');
  await page.getByRole('button', { name: 'Create my clip' }).click();
  await expect(page).toHaveURL(/\/present\/job-1\?quick=1$/);
  await expect(page.getByRole('region', { name: 'Try next' })).toBeVisible();
  await shot(page, '03-clip-result.jpg');

  await page.goto('/home');
  await expect(page.getByRole('heading', { level: 1, name: 'Say hi to your persona.' })).toBeVisible();
  await shot(page, '04-home.jpg');

  await page.goto('/talk');
  await page.getByLabel('Message Nova').fill('Tell me a short story');
  await page.getByLabel('Message Nova').press('Enter');
  await expect(page.locator('.message-user .message-content').last()).toHaveText('Tell me a short story');
  await shot(page, '05-talk.jpg');

  await page.goto('/practice');
  await expect(page.getByRole('heading', { name: 'What are you getting ready for?' })).toBeVisible();
  await shot(page, '06-practice.jpg');

  await page.goto('/present/new?template=course-intro');
  await expect(page.getByRole('heading', { level: 1, name: 'Turn a script into a video' })).toBeVisible();
  await shot(page, '07-present-studio.jpg');

  await page.goto('/ask');
  await expect(page.getByRole('heading', { level: 1, name: 'Ask your own documents.' })).toBeVisible();
  await shot(page, '08-ask.jpg');

  await page.goto('/studios');
  await expect(page.getByRole('heading', { name: 'Longer projects, one shelf' })).toBeVisible();
  await shot(page, '09-studios.jpg');

  await page.goto('/studios/storybook');
  await expect(page.getByRole('heading', { name: 'Bedtime stories in a parent voice' })).toBeVisible();
  await shot(page, '10-storybook.jpg');

  await page.goto('/studios/docent');
  await expect(page.getByText('Fictional AI docent - not real staff or a real person').first()).toBeVisible();
  await shot(page, '11-docent.jpg');
});
