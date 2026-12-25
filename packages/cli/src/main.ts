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

if (wantsJson()) {
  process.stdout.write(`${JSON.stringify(await scan(adapters), null, 2)}\n`);
} else {
  console.error('Usage: harnessia --json');
  process.exitCode = 1;
}
