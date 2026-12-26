import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { promisify } from 'node:util';
import type { StepResult, UpdateStep } from '@harnessia/core';
import { findProgram } from './findProgram';
import { asFields, asText, type Fields } from './readJson';

const run = promisify(execFile);

/** Longer than the 120 seconds Claude Code gives to refresh a marketplace. */
const TIMEOUT = 150_000;

/** Runs one of the commands of `planUpdate` or `planToggle`. Never answers for the user. */
export async function runUpdate(
  { command, folder }: UpdateStep,
  timeout = TIMEOUT,
): Promise<StepResult> {
  const fail = (message: string) => ({ ok: false, message });
  const isThere = await stat(folder ?? homedir()).then(
    (found) => found.isDirectory(),
    () => false,
  );
  if (!isThere) return fail('This project is no longer there.');
  const claude = await findProgram('claude');
  if (!claude)
    return fail('Claude Code was not found. Run this command where you have it.');

  try {
    const { stdout } = await run(claude, command.slice(1), {
      cwd: folder ?? homedir(),
      timeout,
      killSignal: 'SIGKILL',
      windowsHide: true,
    });
    return describe(readAnswer(stdout)) ?? fail('Claude Code did not say what it did.');
  } catch (error) {
    const { killed, stdout } = error as { killed?: boolean; stdout?: string };
    if (killed) return fail('Claude Code took too long, so it was stopped.');
    const answer = describe(readAnswer(stdout ?? ''));
    if (answer) return { ...answer, ok: false };
    console.error(error);
    return fail('Claude Code could not do it. See the terminal for details.');
  }
}

/** With `--json`, the last line is the result. */
function readAnswer(output: string): Fields {
  try {
    return asFields(JSON.parse(output.trimEnd().split('\n').at(-1) ?? ''));
  } catch {
    return {};
  }
}

function describe(answer: Fields): StepResult | undefined {
  if (answer.shownCommand) {
    const message =
      'The marketplace asks you to approve a command. Update it in your terminal to see it.';
    return { ok: false, message };
  }
  if (answer.outcome !== 'ok') {
    const message = asText(answer.message);
    return message ? { ok: false, message } : undefined;
  }
  const before = asText(answer.oldVersion);
  const last = asText(answer.newVersion);
  if (answer.updateOutcome === 'updated' && before && last)
    return { ok: true, message: `Updated from ${before} to ${last}` };
  if (answer.updateOutcome === 'up_to_date' && last)
    return { ok: true, message: `Already in the last version, ${last}` };
  return { ok: true, message: 'Done' };
}
