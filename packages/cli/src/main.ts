#!/usr/bin/env node
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  adapters,
  overrides,
  planToggle,
  planUpdate,
  runUpdate,
  starter,
} from '@harnessia/adapters';
import { createSearchFolders, scan } from '@harnessia/core';
import { startServer } from '@harnessia/server';
import { openBrowser } from './openBrowser';

function readMode(): 'json' | 'panel' | 'usage' {
  try {
    const { values } = parseArgs({ options: { json: { type: 'boolean' } } });
    return values.json ? 'json' : 'panel';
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
const folders = createSearchFolders({
  home,
  current: process.cwd(),
  file: join(configDir, 'harnessia', 'config.json'),
});
const scanAll = async () => scan(adapters, await folders.list());

const mode = readMode();
if (mode === 'json') {
  process.stdout.write(`${JSON.stringify(await scanAll(), null, 2)}\n`);
} else if (mode === 'panel') {
  const { url } = await startServer({
    scan: scanAll,
    folders,
    overrides,
    starter,
    updates: { plan: planUpdate, toggle: planToggle, run: runUpdate },
    assetsDir: join(import.meta.dirname, 'web'),
  });
  console.log(`Harnessia is running at ${url}\nPress Ctrl+C to stop.`);
  openBrowser(url);
} else {
  console.error('Usage: harnessia [--json]');
  process.exitCode = 1;
}
