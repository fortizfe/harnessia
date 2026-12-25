#!/usr/bin/env node
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { adapters } from '@harnessia/adapters';
import { scan } from '@harnessia/core';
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

const mode = readMode();
if (mode === 'json') {
  process.stdout.write(`${JSON.stringify(await scan(adapters), null, 2)}\n`);
} else if (mode === 'panel') {
  const { url } = await startServer({
    scan: () => scan(adapters),
    assetsDir: join(import.meta.dirname, 'web'),
  });
  console.log(`Harnessia is running at ${url}\nPress Ctrl+C to stop.`);
  openBrowser(url);
} else {
  console.error('Usage: harnessia [--json]');
  process.exitCode = 1;
}
