import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  realpath,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

let home: string;
let configDir: string;
let panel: ChildProcess;
let url: string;

async function addSkill(name: string, description: string) {
  const dir = join(configDir, 'skills', name);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'SKILL.md'), `---\ndescription: ${description}\n---\n`);
}

/** One skill in a repository, one declared and the rest of unknown origin. */
async function addOrigins() {
  const repo = join(configDir, 'repo');
  await mkdir(repo);
  await rename(join(configDir, 'skills', 'review'), join(repo, 'review'));
  await symlink(join(repo, 'review'), join(configDir, 'skills', 'review'), 'junction');
  const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args]);
  git('init', '-q');
  git('remote', 'add', 'origin', 'https://user:secret@github.com/you/skills.git');
  git('add', '--all');
  git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'one');

  const skills = { 'release-notes': { source: 'they/skills' } };
  await writeFile(join(configDir, '.skill-lock.json'), JSON.stringify({ skills }));
}

/** A PATH with nothing but git, so that the command cannot open a real browser. */
async function gitOnlyPath(): Promise<string> {
  // Windows opens the browser without PATH, and git does not work from another folder.
  if (process.platform === 'win32') return process.env.PATH ?? '';
  const bin = join(configDir, 'bin');
  await mkdir(bin, { recursive: true });
  const git = execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' });
  await symlink(git.trim(), join(bin, 'git')).catch(() => {});
  return bin;
}

async function startPanel(): Promise<{ child: ChildProcess; url: string }> {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH'),
  );
  const child = spawn(process.execPath, [resolve('packages/cli/dist/main.js')], {
    env: {
      ...env,
      PATH: await gitOnlyPath(),
      HOME: home,
      USERPROFILE: home,
      APPDATA: join(home, 'AppData'),
      CLAUDE_CONFIG_DIR: configDir,
    },
    cwd: join(home, 'empty'),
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

/** Windows does not delete the folder a running program is in, so this waits. */
function stop(child: ChildProcess) {
  const closed = new Promise((done) => child.on('close', done));
  child.kill();
  return closed;
}

test.beforeAll(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-e2e-')));
  configDir = join(home, '.claude');
  await mkdir(join(home, 'work', 'app', '.claude', 'skills', 'deploy'), {
    recursive: true,
  });
  await writeFile(
    join(home, 'work', 'app', '.claude', 'skills', 'deploy', 'SKILL.md'),
    'Ship',
  );
  await mkdir(join(home, 'empty'));
  await addSkill('release-notes', 'Write release notes from the git history');
  await addSkill('review', `Review a change. ${'A long description. '.repeat(30)}`);
  await addSkill(`unbroken-${'x'.repeat(80)}`, 'A very long name');
  await addOrigins();
  await symlink(
    join(configDir, 'nowhere'),
    join(configDir, 'skills', 'gone'),
    'junction',
  );
  ({ child: panel, url } = await startPanel());
});

test.afterAll(async () => {
  await stop(panel);
  await rm(home, { recursive: true, force: true });
});

test('lists, searches and warns, talking only to the local server', async ({ page }) => {
  const origins = new Set<string>();
  page.on('request', (request) => origins.add(new URL(request.url()).origin));
  await page.goto(url);

  await expect(page.getByRole('heading', { name: 'release-notes' })).toBeVisible();
  await expect(page.getByText('The link target does not exist')).toBeVisible();

  await page.getByRole('searchbox').fill('git history');
  await expect(page.getByRole('status', { name: 'Results' })).toHaveText('1 skill');

  expect([...origins]).toEqual([new URL(url).origin]);
});

test('shows where each skill comes from, without credentials', async ({ page }) => {
  await page.goto(url);
  const card = (name: string) => page.getByRole('listitem').filter({ hasText: name });

  await expect(card('Review a change')).toContainText('Repositoryyou/skills');
  await expect(card('Review a change')).toContainText('last commit');
  await expect(card('they/skills')).toContainText('Declared in .skill-lock.json');
  await expect(card('unbroken-')).toContainText('Unknown origin');

  await card('Review a change').getByText('Location').click();
  await expect(card('Review a change')).toContainText(
    'https://github.com/you/skills.git',
  );
  await expect(page.locator('body')).not.toContainText('secret');
});

test('filters by scope and changes the search folders', async ({ page }) => {
  await page.goto(url);
  const results = page.getByRole('status', { name: 'Results' });
  await expect(results).toHaveText('3 skills');

  await page.getByText('Search folders (1)').click();
  await page.getByRole('textbox', { name: 'Add a folder' }).fill('/');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('outside your home');

  await page.getByRole('textbox', { name: 'Add a folder' }).fill('~/work');
  await page.keyboard.press('Enter');
  await expect(results).toHaveText('4 skills');
  await page.getByRole('combobox', { name: 'Scope' }).selectOption('Project');
  await expect(results).toHaveText('1 skill');
  await expect(page.getByText('project · app')).toBeVisible();

  await page.reload();
  await expect(results).toHaveText('4 skills');
  await page.getByText('Search folders (2)').click();
  await page.getByRole('button', { name: /^Remove/ }).click();
  await expect(results).toHaveText('3 skills');
  await expect(page.locator('.folders summary')).toBeFocused();
});

test('shows nothing without the session key', async ({ page }) => {
  await page.goto(new URL(url).origin);

  await expect(page.getByRole('alert')).toContainText('Open the address printed');
  await expect(page.getByRole('heading', { name: 'review' })).toBeHidden();
});

test('rescans on Refresh', async ({ page }) => {
  await page.goto(url);
  await expect(page.getByRole('status', { name: 'Results' })).toHaveText('3 skills');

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

    for (const summary of await page.locator('.card summary, .folders summary').all())
      await summary.click();
    const { violations } = await new AxeBuilder({ page }).analyze();

    expect(violations).toEqual([]);
  });
}

for (const width of [360, 1280]) {
  test(`fits ${width}px with targets of at least 44px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(url);
    await expect(page.getByRole('heading', { name: 'review' })).toBeVisible();

    for (const summary of await page.locator('.card summary, .folders summary').all())
      await summary.click();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    for (const target of await page.locator('button, input, select, summary').all()) {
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
    page.getByRole('combobox', { name: 'Scope' }),
    page.getByRole('combobox', { name: 'Origin' }),
    page.locator('.folders summary'),
    page.locator('.warnings summary'),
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

  await stop(own.child);
  await page.getByRole('button', { name: 'Refresh' }).click();

  await expect(page.getByRole('alert')).toContainText('Is it still running');
  await expect(page.getByRole('heading', { name: 'review' })).toBeVisible();
});
