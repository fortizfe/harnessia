#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  adapters,
  addBase,
  chooseBase,
  compareCommits,
  excludeProject,
  overrides,
  planToggle,
  planUpdate,
  runUpdate,
  starter,
} from '@harnessia/adapters';
import {
  createSearchFolders,
  createSettings,
  findRepositoryRoot,
  scan,
} from '@harnessia/core';
import { startServer } from '@harnessia/server';
import { openBrowser } from './openBrowser';
import { summarize } from './summarize';
import { toMarkdown } from './toMarkdown';
import { toReportHtml } from './toReportHtml';

type Mode = 'json' | 'report' | 'panel' | 'usage' | { range: string; isJson: boolean };

function readMode(): Mode {
  try {
    const { values } = parseArgs({
      options: {
        json: { type: 'boolean' },
        report: { type: 'boolean' },
        diff: { type: 'string' },
      },
    });
    const { json: isJson = false, report, diff: range } = values;
    if (range === '' || range?.includes('...') || (report && (isJson || range)))
      return 'usage';
    if (range) return { range, isJson };
    return isJson ? 'json' : report ? 'report' : 'panel';
  } catch {
    return 'usage';
  }
}

// A reader such as `head` may close the pipe before we finish writing.
process.stdout.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EPIPE') throw error;
});

const home = homedir();
const configDir =
  process.platform === 'win32'
    ? process.env.APPDATA || join(home, 'AppData', 'Roaming')
    : join(home, '.config');
const settings = createSettings(join(configDir, 'harnessia', 'config.json'));
const folders = createSearchFolders({ home, current: process.cwd(), settings });
const scanAll = async () => {
  const result = await scan(adapters, await folders.list());
  return addBase(result, (await settings.read()).saved);
};

async function writeReport() {
  const result = await scanAll();
  const scannedAt = new Date().toISOString();
  const file = resolve(`harnessia-report-${scannedAt.slice(0, 10)}.html`);
  try {
    // It never replaces a file, nor follows a link.
    await writeFile(file, toReportHtml(summarize(result, scannedAt)), { flag: 'wx' });
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    console.error(
      code === 'EEXIST'
        ? `${file} already exists. Move it or delete it, and try again.`
        : `The report could not be written: ${message}`,
    );
    process.exitCode = 1;
    return;
  }
  if (result.skills.length === 0) {
    const searched = result.folders.flatMap(({ path, problem }) =>
      problem ? [] : `\n  ${path}`,
    );
    console.log(`No skills were found. Harnessia looked in:${searched.join('')}`);
  }
  console.log(
    `The report is in ${file}\nIt has the names of your repositories and skills. Nothing was sent.`,
  );
}

async function printChanges(range: string, isJson: boolean) {
  const [from = '', to = ''] = range.split('..');
  const repository = await findRepositoryRoot(process.cwd());
  const changes = repository
    ? await compareCommits(repository, from || 'HEAD', to || 'HEAD')
    : { problem: 'This folder is not inside a Git repository.' };
  if ('problem' in changes) {
    console.error(changes.problem);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(
    isJson ? `${JSON.stringify(changes, null, 2)}\n` : toMarkdown(changes),
  );
}

const mode = readMode();
if (mode === 'json') {
  process.stdout.write(`${JSON.stringify(await scanAll(), null, 2)}\n`);
} else if (typeof mode === 'object') {
  await printChanges(mode.range, mode.isJson);
} else if (mode === 'report') {
  await writeReport();
} else if (mode === 'panel') {
  const { url } = await startServer({
    scan: scanAll,
    folders,
    chooseBase: (repository) => chooseBase(settings, repository),
    excludeProject: (path, isExcluded) => excludeProject(settings, path, isExcluded),
    overrides,
    starter,
    updates: { plan: planUpdate, toggle: planToggle, run: runUpdate },
    assetsDir: join(import.meta.dirname, 'web'),
  });
  console.log(`Harnessia is running at ${url}\nPress Ctrl+C to stop.`);
  openBrowser(url);
} else {
  console.error(
    'Usage: harnessia [--json | --report | --diff <commit>[..<commit>] [--json]]',
  );
  process.exitCode = 1;
}
