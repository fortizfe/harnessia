import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

let home: string;
let configDir: string;
let panel: ChildProcess;
let url: string;

const DOCUMENT = `
## Usage

| ${'Column '.repeat(3)}| ${'Another '.repeat(3)}| ${'x'.repeat(60)} |
|---|---|---|
| a | b | c |

\`\`\`sh
echo ${'long '.repeat(40)}
\`\`\`

<script>alert(1)</script> <img src="https://example.com/a.png" onerror="alert(1)">

[bad](javascript:alert(1)) ![remote](https://example.com/b.png) [web](https://example.com)
`;

async function addSkill(name: string, description: string, body = '') {
  const dir = join(configDir, 'skills', name);
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, 'SKILL.md'),
    `---\ndescription: ${description}\n---\n${body}`,
  );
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
  await mkdir(join(repo, 'spare'));
  await writeFile(join(repo, 'spare', 'SKILL.md'), 'Not installed yet');
  await writeFile(join(repo, 'AGENTS.md'), 'Be brief');
  const server = { command: 'x', env: { TOKEN: 'mcp-secret' } };
  const mcpServers = { ['database-'.repeat(12)]: server };
  await writeFile(join(repo, '.mcp.json'), JSON.stringify({ mcpServers }));
  await mkdir(join(repo, '.claude'));
  const hooks = { Stop: [{ hooks: [{ type: 'command', command: 'hook-secret' }] }] };
  await writeFile(join(repo, '.claude', 'settings.json'), JSON.stringify({ hooks }));
  git('add', '--all');
  git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'one');

  const skills = { 'release-notes': { source: 'they/skills' } };
  await writeFile(join(configDir, '.skill-lock.json'), JSON.stringify({ skills }));
}

/** A repository whose server is a folder: the only one a test may check. */
async function addCheckable() {
  const server = join(home, 'you', 'checked.git');
  const repo = join(home, 'empty', 'checked');
  const git = (...args: string[]) => execFileSync('git', args);
  git('init', '-q', '--bare', '-b', 'main', server);
  git('init', '-q', '-b', 'main', repo);
  const identity = ['-c', 'user.name=t', '-c', 'user.email=t@example.com'];
  git('-C', repo, ...identity, 'commit', '-qm', 'one', '--allow-empty');
  git('-C', repo, 'push', '-q', server, 'main');
  git('-C', repo, 'remote', 'add', 'origin', 'host:you/checked.git');
  // In place of `ssh`: it runs on this machine what would run on the server.
  const ssh = join(home, 'ssh.sh').replaceAll('\\', '/');
  const run = `cd "${home.replaceAll('\\', '/')}" || exit 1`;
  await writeFile(ssh, `for last; do :; done\n${run}\nexec /bin/sh -c "$last"\n`);
  await writeFile(join(home, '.gitconfig'), `[core]\n  sshCommand = /bin/sh "${ssh}"\n`);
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

/** What the command runs with: nothing of who runs the tests. */
async function ownHome() {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH'),
  );
  return {
    env: {
      ...env,
      PATH: await gitOnlyPath(),
      HOME: home,
      USERPROFILE: home,
      APPDATA: join(home, 'AppData'),
      CLAUDE_CONFIG_DIR: configDir,
    },
    cwd: join(home, 'empty'),
  };
}

const command = resolve('packages/cli/dist/main.js');

async function startPanel(): Promise<{ child: ChildProcess; url: string }> {
  const child = spawn(process.execPath, [command], await ownHome());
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
  // Two more agents that are set up and have no skills.
  for (const agent of ['.codex', '.gemini']) await mkdir(join(home, agent));
  await mkdir(join(home, 'work', 'app', '.claude', 'skills', 'deploy'), {
    recursive: true,
  });
  await writeFile(
    join(home, 'work', 'app', '.claude', 'skills', 'deploy', 'SKILL.md'),
    'Ship',
  );
  await mkdir(join(home, 'empty'));
  await addSkill('release-notes', 'Write release notes from the git history', DOCUMENT);
  await addSkill('review', `Review a change. ${'A long description. '.repeat(30)}`);
  await addSkill(`unbroken-${'x'.repeat(80)}`, 'A very long name');
  // Its other keys, such as this one, are private.
  const usage = { usageCount: 4, lastUsedAt: Date.now() };
  await writeFile(
    join(configDir, '.claude.json'),
    JSON.stringify({ email: 'private@example.com', skillUsage: { review: usage } }),
  );
  await addOrigins();
  await addCheckable();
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
  await page.goto(`${url}/skills`);

  await expect(page.getByRole('heading', { name: 'release-notes' })).toBeVisible();
  await page.getByText('Warnings (1)').click();
  await expect(page.getByText('The link target does not exist')).toBeVisible();

  await page.getByRole('searchbox').fill('git history');
  await expect(page.getByRole('status', { name: 'Results' })).toHaveText('1 skill');

  expect([...origins]).toEqual([new URL(url).origin]);
});

test('shows where each skill comes from, without credentials', async ({ page }) => {
  await page.goto(`${url}/skills`);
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
  await page.goto(`${url}/skills`);
  const results = page.getByRole('status', { name: 'Results' });
  await expect(results).toHaveText('3 skills');

  await page.getByText('Search folders (1)').click();
  await page.getByRole('textbox', { name: 'Add a folder' }).fill('/');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('outside your home');

  await page.getByRole('textbox', { name: 'Add a folder' }).fill('~/work');
  await page.keyboard.press('Enter');
  await expect(results).toHaveText('4 skills');
  await page.getByRole('button', { name: '1 Project' }).click();
  await expect(results).toHaveText('1 skill');
  await expect(page.locator('.meta').getByText('project · app')).toBeVisible();

  await page.reload();
  await expect(results).toHaveText('4 skills');
  await page.getByText('Search folders (2)').click();
  await page.getByRole('button', { name: /^Remove/ }).click();
  await expect(results).toHaveText('3 skills');
  await expect(page.locator('.folders summary')).toBeFocused();
});

test('chooses a band of the flow and opens its repository', async ({ page }) => {
  await page.goto(`${url}/skills`);
  const results = page.getByRole('status', { name: 'Results' });
  await expect(results).toHaveText('3 skills');

  await page.locator('.flow path[data-kind="repository"]').first().click();
  await expect(results).toHaveText('1 skill');
  await page.getByRole('link', { name: 'Open repository' }).click();

  await expect(page.getByRole('heading', { name: 'you/skills' })).toBeInViewport();
});

test('shows nothing without the session key', async ({ page }) => {
  await page.goto(new URL(url).origin);

  await expect(page.getByRole('alert')).toContainText('Open the address printed');
  await expect(page.getByRole('heading', { name: 'review' })).toBeHidden();
});

test('rescans on Refresh', async ({ page }) => {
  await page.goto(`${url}/skills`);
  await expect(page.getByRole('status', { name: 'Results' })).toHaveText('3 skills');

  await addSkill('added-later', 'New');
  await page.getByRole('button', { name: 'Refresh' }).click();

  await expect(page.getByRole('heading', { name: 'added-later' })).toBeVisible();
  await rm(join(configDir, 'skills', 'added-later'), { recursive: true });
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`has no accessibility violations in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto(`${url}/skills`);
    await expect(page.getByRole('heading', { name: 'review' })).toBeVisible();

    for (const summary of await page
      .locator('.card summary:visible, .notes summary')
      .all())
      await summary.click();
    const { violations } = await new AxeBuilder({ page }).analyze();

    expect(violations).toEqual([]);
  });
}

for (const width of [360, 1280]) {
  test(`fits ${width}px with targets of at least 44px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${url}/skills`);
    await expect(page.getByRole('heading', { name: 'review' })).toBeVisible();

    for (const summary of await page
      .locator('.card summary:visible, .notes summary')
      .all())
      await summary.click();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    for (const target of await page
      .locator('button:visible, input:visible, select:visible, summary:visible')
      .all()) {
      const box = await target.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(box?.width).toBeGreaterThanOrEqual(44);
    }
  });
}

test('works with the keyboard, showing the focus', async ({ page }) => {
  await page.goto(`${url}/skills`);
  await expect(page.getByRole('heading', { name: 'review' })).toBeVisible();

  for (const control of [
    page.getByRole('link', { name: 'Repositories' }),
    page.getByRole('link', { name: 'Skills', exact: true }),
    page.getByRole('link', { name: 'Team' }),
    page.getByRole('button', { name: 'Refresh' }),
    page.locator('.folders summary'),
    page.locator('.warnings summary'),
    // Three origins and their only scope.
    ...[0, 1, 2, 3].map((i) => page.locator('.node').nth(i)),
    page.getByRole('searchbox'),
  ]) {
    await page.keyboard.press('Tab');
    await expect(control).toBeFocused();
    await expect(control).toHaveCSS('outline-style', 'solid');
  }
});

test('does not move when reduced motion is asked for', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${url}/skills`);

  await page.getByRole('button', { name: 'Refresh' }).hover();
  await page.mouse.down();

  await expect(page.getByRole('button', { name: 'Refresh' })).toHaveCSS(
    'transform',
    'none',
  );
});

test('says so when the server stops', async ({ page }) => {
  const own = await startPanel();
  await page.goto(`${own.url}/skills`);
  await expect(page.getByRole('heading', { name: 'review' })).toBeVisible();

  await stop(own.child);
  await page.getByRole('button', { name: 'Refresh' }).click();

  await expect(page.getByRole('alert')).toContainText('Is it still running');
  await expect(page.getByRole('heading', { name: 'review' })).toBeVisible();
});

test('opens a skill, keeps its address and goes back where it was', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 400 });
  await page.goto(`${url}/skills`);
  const link = page.getByRole('link', { name: 'review', exact: true });
  await link.scrollIntoViewIfNeeded();
  const position = await page.evaluate(() => window.scrollY);
  expect(position).toBeGreaterThan(0);

  await link.click();
  const title = page.getByRole('heading', { level: 2, name: 'review' });
  await expect(title).toBeFocused();
  await page.reload();
  await expect(title).toBeVisible();
  await expect(page).toHaveTitle('review · Harnessia');

  await page.goBack();
  await expect(link).toBeFocused();
  await page.goForward();
  await expect(title).toBeVisible();
  await page.getByRole('link', { name: 'Back to skills' }).click();
  await expect(link).toBeFocused();

  // Without reloading in between, the position is kept too.
  await link.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  await link.click();
  await expect(title).toBeFocused();
  await page.goBack();
  await expect(link).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
});

test('runs and loads nothing from a hostile document', async ({ page }) => {
  const origins = new Set<string>();
  let dialogs = 0;
  page.on('request', (request) => origins.add(new URL(request.url()).origin));
  page.on('dialog', (dialog) => {
    dialogs += 1;
    void dialog.dismiss();
  });
  await page.goto(`${url}/skills`);
  await page.getByRole('link', { name: 'release-notes' }).click();

  const document = page.locator('.document');
  await expect(document).toContainText('<script>alert(1)</script>');
  await expect(document).toContainText('Image: remote');
  await expect(document.locator('img, script')).toHaveCount(0);
  await expect(document.locator('pre:has(> .html)')).toHaveCSS('white-space', 'pre-wrap');
  await expect(document.getByRole('link')).toHaveCount(1);
  await document.getByText('bad').click();

  expect(dialogs).toBe(0);
  expect([...origins]).toEqual([new URL(url).origin]);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the detail has no accessibility violations in ${colorScheme} mode`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto(`${url}/skills`);
    await page.getByRole('link', { name: 'release-notes' }).click();
    await expect(page.getByRole('table')).toBeVisible();

    const { violations } = await new AxeBuilder({ page }).analyze();

    expect(violations).toEqual([]);
  });
}

test('shows as written a document too deep to format', async ({ page }) => {
  await addSkill('too-deep', 'Nested', `${'>'.repeat(20000)} x`);
  await page.goto(`${url}/skills`);
  await page.getByRole('link', { name: 'too-deep' }).click();

  await expect(page.getByText('This document cannot be formatted')).toBeVisible();
  await page.getByRole('link', { name: 'Back to skills' }).click();
  await expect(page.getByRole('link', { name: 'too-deep' })).toBeFocused();
  await rm(join(configDir, 'skills', 'too-deep'), { recursive: true });
});

test('the detail only scrolls tables and code sideways at 360px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`${url}/skills`);
  await page.getByRole('link', { name: 'release-notes' }).click();
  await expect(page.getByRole('table')).toBeVisible();

  const overflow = (selector: string) =>
    page.locator(selector).evaluate((e) => e.scrollWidth - e.clientWidth);
  expect(await overflow('html')).toBeLessThanOrEqual(0);
  expect(await overflow('.document .scroll')).toBeGreaterThan(0);
  expect(await overflow('.document pre:not(:has(.html))')).toBeGreaterThan(0);

  const back = await page.getByRole('link', { name: 'Back to skills' }).boundingBox();
  expect(back?.height).toBeGreaterThanOrEqual(44);
});

const row = (page: Page, name: string) =>
  page.getByRole('list', { name: 'Repositories' }).getByRole('link', { name });

/** Opens the skills that each agent loads in the repository on screen. */
async function openLoaded(page: Page) {
  const loaded = page.getByRole('region', { name: 'What each agent loads here' });
  await expect(loaded).toContainText('3 skills.');
  await loaded.getByText('Personal (3)').click();
  await expect(loaded.getByRole('link', { name: 'release-notes' })).toBeVisible();
  await expect(loaded.getByRole('columnheader')).toHaveText([
    'Skill',
    'Claude Code',
    'Codex',
    'Gemini CLI',
  ]);
}

test('opens on the repositories and checks one only when asked', async ({ page }) => {
  await page.goto(url);
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(
    '2 repositories, nothing pending',
  );
  await row(page, 'you/checked').click();
  const checked = page.getByRole('article', { name: 'you/checked' });
  await expect(checked).toContainText('No uncommitted changes');
  await expect(checked).not.toContainText('checked at');

  await page.getByRole('button', { name: 'Check you/checked' }).click();
  await expect(checked).toContainText('Up to date · checked at');
  await expect(row(page, 'you/checked')).toContainText('Up to date');
  await expect(page.getByRole('status', { name: 'Checks' })).toHaveText(
    'you/checked: Up to date',
  );

  await row(page, 'you/skills').click();
  const skills = page.getByRole('article', { name: 'you/skills' });
  await expect(skills).toContainText('not installed · spare');
  const spare = skills.getByRole('link', { name: 'spare' });
  await spare.click();
  await expect(page.locator('.document')).toContainText('Not installed yet');
  await page.getByRole('link', { name: 'Back to repositories' }).click();
  await expect(spare).toBeFocused();

  await page.goBack();
  await page.reload();
  await expect(page.locator('.document')).toContainText('Not installed yet');
});

test('shows instructions, servers and hooks, but not their secrets', async ({ page }) => {
  const bodies: Promise<string>[] = [];
  page.on('response', (response) => bodies.push(response.text().catch(() => '')));
  await page.goto(url);
  await row(page, 'you/skills').click();
  const list = (name: string) => page.getByRole('list', { name });

  for (const name of ['1 file', '1 server', '1 event'])
    await page.getByText(name, { exact: true }).click();
  await page.setViewportSize({ width: 360, height: 800 });
  await expectToFit(page);
  // Under 52rem the article is fixed, and axe takes the links below for skip links.
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForFunction(() => document.getAnimations().length === 0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  }
  await expect(list('Instructions')).toContainText('AGENTS.md');
  await expect(list('MCP servers')).toContainText('stdio · .mcp.json');
  await expect(list('Hooks')).toContainText(/1 hook · \.claude[\\/]settings\.json/);
  const sent = (await Promise.all(bodies)).join();
  expect(sent).toContain('database-');
  expect(sent).not.toMatch(/mcp-secret|hook-secret/);
});

test('turns a skill off in one repository, and undoes it', async ({ page }) => {
  const file = join(configDir, 'repo', '.claude', 'settings.local.json');
  await page.goto(url);
  await row(page, 'you/skills').click();
  await page.getByText(/^Personal \(/).click();
  const button = page.getByRole('button', { name: /^Turn (on|off) release-notes$/ });

  await button.click();
  const dialog = page.getByRole('dialog', { name: 'Turn off release-notes' });
  await expect(dialog).toContainText('Not in the file');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(button).toBeFocused();
  await expect(readFile(file)).rejects.toThrow('ENOENT');

  await button.click();
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForFunction(() => document.getAnimations().length === 0);
    const { violations } = await new AxeBuilder({ page }).include('dialog').analyze();
    expect(violations).toEqual([]);
  }
  await page.setViewportSize({ width: 360, height: 800 });
  await expectToFit(page);
  await dialog.getByRole('button', { name: 'Turn off' }).click();
  await expect(dialog.getByRole('status')).toHaveText(
    'release-notes is off in this repository',
  );
  expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({
    skillOverrides: { 'release-notes': 'off' },
  });
  await expect(button).toHaveText('Turn on release-notes');

  await dialog.getByRole('button', { name: 'Undo' }).click();
  await expect(dialog.getByRole('status')).toContainText('Undone');
  expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({});
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(button).toBeFocused();
  await expect(button).toHaveText('Turn off release-notes');
  await rm(file);
});

test('shows what skills cost and how much they are used', async ({ page }) => {
  const bodies: Promise<string>[] = [];
  page.on('response', (response) => bodies.push(response.text().catch(() => '')));
  await page.goto(url);
  await row(page, 'you/skills').click();
  const costs = page.getByRole('region', { name: 'What skills cost' });
  await expect(costs).toContainText('tokens in every session');
  await costs.getByText('Cost of each skill').click();
  await costs.getByRole('button', { name: 'Uses' }).click();
  await expect(costs.getByRole('row').nth(1)).toContainText(/review\d+4today/);

  const dots = costs.locator('.plot .cost');
  await expect(dots).toHaveCount(3);
  await dots.first().hover();
  await expect(costs.locator('.tooltip')).toContainText('tokens · ');
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForFunction(() => document.getAnimations().length === 0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  }
  await page.setViewportSize({ width: 360, height: 800 });
  await expectToFit(page);
  expect((await Promise.all(bodies)).join()).not.toContain('private@example.com');
});

test('moves the rows when filtering, and can change its mind halfway', async ({
  page,
}) => {
  await page.goto(url);
  await row(page, 'you/skills').waitFor();
  const { moving, left } = await page.evaluate(async () => {
    const toggle = document.querySelector<HTMLButtonElement>('.toggle');
    toggle?.click();
    await new Promise(requestAnimationFrame);
    toggle?.click();
    const list = document.querySelector('.rows');
    const animations = list?.getAnimations({ subtree: true }) ?? [];
    await Promise.all(animations.map((animation) => animation.finished));
    return {
      moving: animations.length,
      left: list?.getAnimations({ subtree: true }).length,
    };
  });

  expect(moving).toBe(2);
  expect(left).toBe(0);
  await expect(row(page, 'you/skills')).toHaveCSS('opacity', '1');
});

test('filters by the age of the last commit and opens a dot', async ({ page }) => {
  await page.goto(url);
  const timeline = page.getByRole('region', { name: 'Last commit' });
  const dots = timeline.locator('.place');
  await expect(dots).toHaveCount(2);

  await timeline.getByRole('button', { name: '0 Older' }).click();
  await expect(page.getByText('No repositories match these filters')).toBeVisible();
  await expect(dots.first()).toHaveCSS('opacity', '0.2');
  await timeline.getByRole('button', { name: '2 Past week' }).press('Enter');
  await expect(row(page, 'you/skills')).toBeVisible();

  // Both are of today: one is above the other, never over it.
  for (const i of [0, 1]) {
    await dots.nth(i).hover();
    const shown = await page.locator('.tooltip strong').textContent();
    await page.mouse.down();
    await page.mouse.up();
    await expect(page.getByRole('article', { name: shown ?? '' })).toBeVisible();
  }
});

test('goes through the weeks of a repository by pointer and keyboard', async ({
  page,
}) => {
  await page.goto(url);
  await row(page, 'you/skills').click();
  const weeks = page.getByRole('slider', { name: 'Commits per week' });
  const tooltip = page.locator('.tooltip strong');

  await weeks.scrollIntoViewIfNeeded();
  const box = await weeks.boundingBox();
  if (!box) throw new Error('No chart');
  await page.mouse.move(box.x + box.width - 2, box.y + 20);
  await expect(tooltip).toHaveText(/^[1-9]\d* commits?$/);
  await page.mouse.move(box.x + 2, box.y + 20);
  await expect(tooltip).toHaveText('0 commits');

  await weeks.press('End');
  await expect(tooltip).toHaveText(/^[1-9]/);
  await weeks.press('ArrowLeft');
  await expect(tooltip).toHaveText('0 commits');
  await weeks.press('Escape');
  await expect(tooltip).toBeHidden();
});

test('the open repository never covers the header', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 260 });
  await page.goto(url);
  await row(page, 'you/skills').click();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));

  await page.getByRole('button', { name: 'Refresh' }).click({ trial: true });
  await page.getByRole('link', { name: 'Skills', exact: true }).click({ trial: true });
});

test('filters without moving anything when reduced motion is asked for', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url);
  await page.getByRole('button', { name: /Needs attention/ }).click();

  await expect(page.getByText('No repositories match these filters')).toBeVisible();
  const running = () => document.getAnimations().length;
  expect(await page.evaluate(running)).toBe(0);
  await page.getByRole('button', { name: /Needs attention/ }).click();
  await expect(row(page, 'you/skills')).toBeVisible();
  expect(await page.evaluate(running)).toBe(0);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`repositories have no accessibility violations in ${colorScheme} mode`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto(url);
    await row(page, 'you/checked').click();
    await page.getByRole('button', { name: 'Check you/checked' }).click();
    await expect(page.getByText(/checked at/)).toBeVisible();
    await row(page, 'you/skills').click();
    await page.getByRole('button', { name: 'Past month' }).click();
    await openLoaded(page);
    // Colours in the middle of a transition are not the ones to judge.
    await page.waitForFunction(() => document.getAnimations().length === 0);

    const { violations } = await new AxeBuilder({ page }).analyze();

    expect(violations).toEqual([]);
  });
}

test('at 360px a repository covers the list and gives the focus back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(url);
  const link = row(page, 'you/skills');
  const article = page.getByRole('article', { name: 'you/skills' });
  await expect(link).toBeVisible();
  await expect(article).toBeHidden();
  await expectToFit(page);

  await link.click();
  await expect(page.getByRole('heading', { name: 'you/skills' })).toBeFocused();
  await expect(link).toBeHidden();
  await openLoaded(page);
  await expectToFit(page);
  // The names stay when the agents scroll.
  const table = page.locator('.loaded').first();
  const name = table.getByRole('link', { name: 'release-notes' });
  const before = await name.boundingBox();
  await table.evaluate((element) => element.scrollTo(1000, 0));
  expect(await table.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  expect((await name.boundingBox())?.x).toBe(before?.x);
  await page.getByRole('heading', { name: 'you/skills' }).focus();
  // Nothing of what is covered can be reached.
  await page.keyboard.press('Shift+Tab');
  await expect(article.getByRole('link', { name: 'Repositories' })).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(link).toBeFocused();
  await expect(article).toBeHidden();
});

test('says why a repository needs attention, until it does not', async ({ page }) => {
  const changed = join(home, 'empty', 'checked', `${'long-name-'.repeat(12)}.txt`);
  await writeFile(changed, 'x');
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(url);
  await expect(page.getByRole('heading', { level: 2 })).toContainText('1 of 2');
  await row(page, 'you/checked').click();
  const reasons = page.getByRole('region', { name: 'Needs attention' });
  await expect(reasons).toContainText('1 uncommitted change');
  await expect(reasons.getByRole('listitem').last()).toContainText('New long-name-');
  await expectToFit(page);
  // Under 52rem the article is fixed, and axe takes the links below for skip links.
  await page.setViewportSize({ width: 1280, height: 800 });

  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForFunction(() => document.getAnimations().length === 0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  }

  await rm(changed);
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(reasons).toBeHidden();
  await expect(page.getByRole('button', { name: 'Refresh' })).toBeFocused();
});

/** Installs a plugin for the user and, in an older version, for a project. */
async function addPluginTwice() {
  const plugins = join(configDir, 'plugins');
  const entries = [];
  for (const version of ['2.0.0', '1.0.0']) {
    const installPath = join(plugins, 'cache', 'market', 'tools', version);
    for (const name of ['tool-one', 'tool-two']) {
      await mkdir(join(installPath, 'skills', name), { recursive: true });
      await writeFile(join(installPath, 'skills', name, 'SKILL.md'), version);
    }
    entries.push({ scope: 'user', version, installPath });
  }
  const project = { scope: 'project', projectPath: join(home, 'work', 'app') };
  const list = { 'tools@market': [entries[0], { ...entries[1], ...project }] };
  await writeFile(
    join(plugins, 'installed_plugins.json'),
    JSON.stringify({ version: 2, plugins: list }),
  );
}

test('starts the harness of a repository from another', async ({ page }) => {
  test.skip(process.platform === 'win32', 'The fake APM is a shell script');
  const apm = join(configDir, 'bin', 'apm');
  await writeFile(
    apm,
    `#!/bin/sh
case "$*" in
  --version) echo 'version 1.0.1' ;;
  *) echo "$PWD" >> "${configDir}/ran"; echo 'name: x' > apm.yml ;;
esac
`,
  );
  await chmod(apm, 0o755);
  const repo = join(home, 'empty', 'checked');
  const file = join(configDir, 'repo', '.mcp.json');
  const before = await readFile(file, 'utf8');
  await writeFile(
    file,
    JSON.stringify({ mcpServers: { docs: { command: 'docs', env: { KEY: 'hidden' } } } }),
  );
  await page.goto(url);
  await row(page, 'you/checked').click();
  const button = page.getByRole('button', { name: 'Start from another repository' });
  await button.click();
  const dialog = page.getByRole('dialog', { name: 'Start you/checked' });
  await dialog.getByLabel('Take from').selectOption('you/skills');
  await expect(dialog.getByText('Set KEY.')).toBeVisible();
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForFunction(() => document.getAnimations().length === 0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  }
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();

  await button.click();
  await dialog.getByLabel('Take from').selectOption('you/skills');
  await dialog.getByRole('checkbox', { name: /docs/ }).check();
  await page.setViewportSize({ width: 360, height: 800 });
  await expectToFit(page);
  await dialog.getByRole('button', { name: 'Download and review' }).click();
  await expect(dialog).toContainText(/--env 'KEY=\$\{KEY\}' -- docs/);
  await expect(dialog.getByRole('list', { name: 'Files' })).toHaveText('Newapm.yml');
  expect(await readFile(join(configDir, 'ran'), 'utf8')).not.toContain(repo);
  await expectToFit(page);

  await dialog.getByRole('button', { name: 'Install' }).click();
  await expect(dialog.getByRole('status')).toHaveText('you/checked has its harness');
  await expect(dialog).toContainText('not committed');
  expect(await readFile(join(repo, 'apm.yml'), 'utf8')).toBe('name: x\n');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(button).toBeHidden();
  await expect(page.getByRole('heading', { name: 'you/checked' })).toBeFocused();

  await writeFile(file, before);
  await rm(join(repo, 'apm.yml'));
  await rm(apm);
});

/** The file is read without Harnessia, on any screen and on paper. */
async function expectReport(page: Page, file: string) {
  const report = await page.context().newPage();
  const asked: string[] = [];
  report.on('request', (request) => asked.push(request.url()));
  const address = pathToFileURL(file).href;
  await report.goto(address);
  const cell = report.getByRole('cell');
  await expect(cell).toContainText('Changed by hand');
  for (const colorScheme of ['light', 'dark'] as const) {
    await report.emulateMedia({ colorScheme });
    expect((await new AxeBuilder({ page: report }).analyze()).violations).toEqual([]);
  }
  await report.setViewportSize({ width: 360, height: 800 });
  await expectToFit(report);
  await report.emulateMedia({ media: 'print' });
  await expect(cell).toBeVisible();
  await expect(report.getByRole('columnheader', { name: 'lint' })).toBeVisible();
  expect(asked).toEqual([address]);
  await report.close();
}

test('writes a report that anybody can open', async ({ page }) => {
  const said = execFileSync(process.execPath, [command, '--report'], {
    ...(await ownHome()),
    encoding: 'utf8',
  });
  const file = /The report is in (.*)/.exec(said)?.[1]?.trim() ?? '';
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  const address = pathToFileURL(file).href;
  await page.goto(address);

  const unused = page.getByRole('table', { name: 'Never used' });
  await expect(unused.getByRole('row', { name: /release-notes/ })).toBeVisible();
  await expect(unused.getByRole('row', { name: /^review/ })).toHaveCount(0);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
  await page.setViewportSize({ width: 320, height: 800 });
  await expectToFit(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.emulateMedia({ media: 'print' });
  await expect(
    page.getByRole('columnheader', { name: 'Skill', exact: true }),
  ).toBeVisible();
  expect(asked).toEqual([address]);
  await rm(file);
});

test('chooses the base of the team and starts from it', async ({ page }) => {
  const root = join(configDir, 'repo');
  await writeFile(
    join(root, 'apm.yml'),
    'name: base\ndependencies:\n  apm: [you/tools/lint#v1]\n',
  );
  // As APM leaves a project, and somebody has changed a file.
  const checked = join(home, 'empty', 'checked');
  const file = '.claude/skills/lint/SKILL.md';
  await mkdir(join(checked, '.claude/skills/lint'), { recursive: true });
  await writeFile(join(checked, file), 'mine');
  await writeFile(
    join(checked, 'apm.lock.yaml'),
    `dependencies:
  - repo_url: you/tools
    virtual_path: lint
    resolved_commit: ${'a'.repeat(40)}
    resolved_ref: v1
    deployed_file_hashes: { ${file}: 'sha256:0' }
`,
  );
  await page.goto(url);
  await page.getByRole('link', { name: 'Team' }).click();
  await page.getByLabel('Choose a repository').selectOption('you/skills');
  await page.getByRole('button', { name: 'Use as team base' }).click();
  await expect(page.getByRole('status', { name: 'Team base' })).toHaveText(
    'Team base saved',
  );
  const panel = page.getByRole('region', { name: 'you/skills' });
  await expect(panel).toContainText('Other packages (1)');
  await expect(panel).toContainText('not committed');
  const map = page.getByRole('table', { name: /the base$/ });
  const project = map.getByRole('row', { name: /you\/checked/ });
  await expect(project.getByRole('cell')).toContainText(`Changed by hand${file}`);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForFunction(() => document.getAnimations().length === 0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  }

  const renew = project.getByRole('button', { name: 'Bring up to date you/checked' });
  await renew.click();
  const dialog = page.getByRole('dialog', { name: 'Bring you/checked up to date' });
  await expect(dialog.getByRole('region', { name: 'Changed by hand' })).toContainText(
    file,
  );
  // There is nothing else to correct.
  await expect(dialog.getByRole('button')).toHaveText(['Close']);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(renew).toBeFocused();

  await page.getByRole('button', { name: 'Export' }).click();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download HTML' }).click();
  const report = join(configDir, 'report.html');
  await (await downloading).saveAs(report);
  await page.keyboard.press('Escape');
  await expectReport(page, report);

  // It is remembered.
  await page.reload();
  await expect(panel).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(project).toContainText('Changed by hand');
  await project.getByRole('button', { name: 'Leave out you/checked' }).click();
  await expect(map).toBeHidden();
  await page.getByText('Left out (1)').click();
  await expectToFit(page);
  await page.getByRole('button', { name: 'Include you/checked' }).click();
  await expect(project).toBeVisible();
  await expectToFit(page);
  await page.getByRole('link', { name: 'Repositories' }).click();
  await row(page, 'you/checked').click();
  await page.getByRole('button', { name: 'Start from another repository' }).click();
  await expect(page.getByLabel('Take from').getByRole('option').nth(1)).toHaveText(
    'you/skills (team base)',
  );
  await page.keyboard.press('Escape');

  // The open repository covers the rest on a narrow screen.
  await page.locator('.back:visible').click();
  await page.getByRole('link', { name: 'Team' }).click();
  await page.getByRole('button', { name: 'Stop using a base' }).click();
  await expect(panel).toBeHidden();
  await rm(join(root, 'apm.yml'));
  await rm(join(checked, 'apm.lock.yaml'));
  await rm(join(checked, '.claude'), { recursive: true });
});

test('gives one warning for a plugin in two versions', async ({ page }) => {
  await addPluginTwice();
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(url);
  await page.getByText('Warnings (2)').click();

  const copies = page.getByRole('list', { name: 'Copies of tools@market' });
  await expect(copies.getByRole('listitem')).toHaveText([
    '2.0.0 for all your projects',
    `1.0.0 only in ${join(home, 'work', 'app')}`,
  ]);
  await expect(page.locator('.warnings')).toContainText('tool-one, tool-two');
  await expectToFit(page);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  }
  await rm(join(configDir, 'plugins'), { recursive: true });
});

test('turns a plugin on in one repository, and off again', async ({ page }) => {
  test.skip(process.platform === 'win32', 'The fake Claude Code is a shell script');
  await addPluginTwice();
  const claude = join(configDir, 'bin', 'claude');
  await writeFile(
    claude,
    `#!/bin/sh
[ "$2" = enable ] && on=true || on=false
echo "{\\"enabledPlugins\\":{\\"$3\\":$on}}" > .claude/settings.local.json
echo '{"outcome":"ok","message":"Done"}'
`,
  );
  await chmod(claude, 0o755);
  await page.goto(url);
  await row(page, 'you/skills').click();
  const plugins = page.getByRole('region', { name: 'Plugins', exact: true });
  await plugins.getByText('1 plugin, 0 on').click();

  await plugins.getByRole('button', { name: 'Turn on tools@market' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(
    'claude plugin enable tools@market --scope local --json',
  );
  await expect(dialog).toContainText('Skills that turn on: tool-one, tool-two');
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForFunction(() => document.getAnimations().length === 0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  }
  await page.setViewportSize({ width: 360, height: 800 });
  await expectToFit(page);
  await dialog.getByRole('button', { name: 'Turn on' }).click();
  await expect(dialog.getByRole('status')).toHaveText(
    'tools@market is on in this repository',
  );
  await dialog.getByRole('button', { name: 'Turn it off again' }).click();
  await dialog.getByRole('button', { name: 'Turn off' }).click();
  await expect(dialog.getByRole('status')).toHaveText(
    'tools@market is off in this repository',
  );
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(plugins.getByRole('button', { name: /^Turn on/ })).toBeFocused();

  await rm(join(configDir, 'repo', '.claude', 'settings.local.json'));
  await rm(claude);
  await rm(join(configDir, 'plugins'), { recursive: true });
});

test('updates a plugin once its commands are confirmed', async ({ page }) => {
  test.skip(process.platform === 'win32', 'The fake Claude Code is a shell script');
  await addPluginTwice();
  const list = join(configDir, 'plugins', 'installed_plugins.json');
  // What Claude Code would leave: both copies in the folder of the last version.
  const after = (await readFile(list, 'utf8')).replaceAll('1.0.0', '2.0.0');
  await writeFile(`${list}.after`, after);
  const claude = join(configDir, 'bin', 'claude');
  await writeFile(
    claude,
    `#!/bin/sh
case "$*" in
  *project*) [ "$(pwd)" = "${join(home, 'work', 'app')}" ] && /bin/cp "${list}.after" "${list}" ;;
esac
echo '{"outcome":"ok","updateOutcome":"updated","oldVersion":"1.0.0","newVersion":"2.0.0"}'
`,
  );
  await chmod(claude, 0o755);

  await page.setViewportSize({ width: 360, height: 700 });
  await page.goto(url);
  await page.getByText('Warnings (2)').click();
  const update = page.getByRole('button', { name: 'Update all copies of tools@market' });
  await update.click();
  const dialog = page.getByRole('dialog', { name: 'Update tools@market' });
  await expect(dialog.getByRole('listitem')).toHaveCount(3);
  await expectToFit(page);
  expect(await dialog.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  }
  // Nothing behind it can be reached.
  for (const name of ['Cancel', 'Update']) {
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button', { name })).toBeFocused();
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(update).toBeFocused();

  await update.click();
  await dialog.getByRole('button', { name: 'Update' }).click();
  await expect(dialog.getByRole('status')).toHaveText(
    'Every copy is in the same version',
  );
  await expect(dialog).toContainText('Updated from 1.0.0 to 2.0.0');
  await expect(page.getByText('Warnings (1)')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('.warnings summary')).toBeFocused();

  await rm(claude);
  await rm(join(configDir, 'plugins'), { recursive: true });
});

/** No sideways scroll, and targets of at least 44px. */
async function expectToFit(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  // The dots are smaller, and the list next to them has the same links.
  const targets =
    'button:visible, summary:visible, nav a:visible, .explorer a:not(.place, .cost):visible';
  // All at once: the page may still be changing to its new width.
  const small = () =>
    page.locator(targets).evaluateAll((all) =>
      all.flatMap((one) => {
        const { width, height } = one.getBoundingClientRect();
        // Those that have just been hidden have no size.
        return width > 0 && Math.min(width, height) < 44 ? [one.outerHTML] : [];
      }),
    );
  await expect.poll(small).toEqual([]);
}
