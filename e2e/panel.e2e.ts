import { type ChildProcess, spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

let configDir: string;
let panel: ChildProcess;
let url: string;

async function addSkill(name: string, description: string) {
  const dir = join(configDir, 'skills', name);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'SKILL.md'), `---\ndescription: ${description}\n---\n`);
}

async function startPanel(): Promise<{ child: ChildProcess; url: string }> {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH'),
  );
  // An empty PATH stops the command from opening a real browser.
  const child = spawn(process.execPath, [resolve('packages/cli/dist/main.js')], {
    env: { ...env, PATH: '', CLAUDE_CONFIG_DIR: configDir },
  });
  const found = await new Promise<string>((done, fail) => {
    child.stdout?.on('data', (chunk) => {
      const match = /http:\/\/127\.0\.0\.1:\d+\/#[\w-]+/.exec(String(chunk));
      if (match) done(match[0]);
    });
    child.on('close', () => fail(new Error('The panel did not start')));
  });
  return { child, url: found };
}

test.beforeAll(async () => {
  configDir = await mkdtemp(join(tmpdir(), 'harnessia-e2e-'));
  await addSkill('release-notes', 'Write release notes from the git history');
  await addSkill('review', `Review a change. ${'A long description. '.repeat(30)}`);
  await addSkill(`unbroken-${'x'.repeat(80)}`, 'A very long name');
  await symlink(
    join(configDir, 'nowhere'),
    join(configDir, 'skills', 'gone'),
    'junction',
  );
  ({ child: panel, url } = await startPanel());
});

test.afterAll(async () => {
  panel.kill();
  await rm(configDir, { recursive: true, force: true });
});

test('lists, searches and warns, talking only to the local server', async ({ page }) => {
  const origins = new Set<string>();
  page.on('request', (request) => origins.add(new URL(request.url()).origin));
  await page.goto(url);

  await expect(page.getByRole('heading', { name: 'release-notes' })).toBeVisible();
  await expect(page.getByText('The link target does not exist')).toBeVisible();

  await page.getByRole('searchbox').fill('git history');
  await expect(page.getByRole('status')).toHaveText('1 skill');

  expect([...origins]).toEqual([new URL(url).origin]);
});

test('shows nothing without the session key', async ({ page }) => {
  await page.goto(new URL(url).origin);

  await expect(page.getByRole('alert')).toContainText('Open the address printed');
  await expect(page.getByRole('heading', { name: 'review' })).toBeHidden();
});

test('rescans on Refresh', async ({ page }) => {
  await page.goto(url);
  await expect(page.getByRole('status')).toHaveText('3 skills');

  await addSkill('added-later', 'New');
  await page.getByRole('button', { name: 'Refresh' }).click();

  await expect(page.getByRole('heading', { name: 'added-later' })).toBeVisible();
  await rm(join(configDir, 'skills', 'added-later'), { recursive: true });
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`has no accessibility violations in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto(url);
    await expect(page.getByRole('heading', { name: 'review' })).toBeVisible();

    const { violations } = await new AxeBuilder({ page }).analyze();

    expect(violations).toEqual([]);
  });
}

for (const width of [360, 1280]) {
  test(`fits ${width}px with targets of at least 44px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(url);
    await expect(page.getByRole('heading', { name: 'review' })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    for (const target of await page.locator('button, input, summary').all()) {
      const box = await target.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(box?.width).toBeGreaterThanOrEqual(44);
    }
  });
}

test('works with the keyboard, showing the focus', async ({ page }) => {
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'review' })).toBeVisible();

  for (const control of [
    page.getByRole('button', { name: 'Refresh' }),
    page.getByRole('searchbox'),
    page.locator('summary'),
  ]) {
    await page.keyboard.press('Tab');
    await expect(control).toBeFocused();
    await expect(control).toHaveCSS('outline-style', 'solid');
  }
  await page.keyboard.press('Enter');
  await expect(page.getByText('The link target does not exist')).toBeHidden();
});

test('does not move when reduced motion is asked for', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url);

  await page.getByRole('button', { name: 'Refresh' }).hover();
  await page.mouse.down();

  await expect(page.getByRole('button', { name: 'Refresh' })).toHaveCSS(
    'transform',
    'none',
  );
});

test('says so when the server stops', async ({ page }) => {
  const own = await startPanel();
  await page.goto(own.url);
  await expect(page.getByRole('heading', { name: 'review' })).toBeVisible();

  own.child.kill();
  await new Promise((done) => own.child.on('close', done));
  await page.getByRole('button', { name: 'Refresh' }).click();

  await expect(page.getByRole('alert')).toContainText('Is it still running');
  await expect(page.getByRole('heading', { name: 'review' })).toBeVisible();
});
