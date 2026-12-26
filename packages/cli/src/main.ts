#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  adapters,
  addBase,
  chooseBase,
  excludeProject,
  overrides,
  planToggle,
  planUpdate,
  runUpdate,
  starter,
} from '@harnessia/adapters';
import { createSearchFolders, createSettings, scan } from '@harnessia/core';
import { startServer } from '@harnessia/server';
import { openBrowser } from './openBrowser';
import { summarize } from './summarize';
import { toReportHtml } from './toReportHtml';

function readMode(): 'json' | 'report' | 'panel' | 'usage' {
  try {
    const { values } = parseArgs({
      options: { json: { type: 'boolean' }, report: { type: 'boolean' } },
    });
    if (values.json && values.report) return 'usage';
    return values.json ? 'json' : values.report ? 'report' : 'panel';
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

const mode = readMode();
if (mode === 'json') {
  process.stdout.write(`${JSON.stringify(await scanAll(), null, 2)}\n`);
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
  console.error('Usage: harnessia [--json | --report]');
  process.exitCode = 1;
}
