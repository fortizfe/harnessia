#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { adapters } from '@harnessia/adapters';
import { scan } from '@harnessia/core';

function wantsJson(): boolean {
  try {
    return parseArgs({ options: { json: { type: 'boolean' } } }).values.json === true;
  } catch {
    return false;
  }
}

// A reader such as `head` may close the pipe before we finish writing.
process.stdout.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EPIPE') throw error;
});

if (wantsJson()) {
  process.stdout.write(`${JSON.stringify(await scan(adapters), null, 2)}\n`);
} else {
  console.error('Usage: harnessia --json');
  process.exitCode = 1;
}
