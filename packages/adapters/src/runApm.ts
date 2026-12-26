import { execFile } from 'node:child_process';
import type { StepResult } from '@harnessia/core';
import { findProgram } from './findProgram';

/** A slow network and a big repository take less. */
const TIMEOUT = 150_000;

/** Runs APM, which cannot ask anything: it skips what needs an approval, and says so. */
export async function runApm(
  args: string[],
  folder: string,
  { env = {}, timeout = TIMEOUT }: { env?: NodeJS.ProcessEnv; timeout?: number } = {},
): Promise<StepResult & { output: string }> {
  const apm = await findProgram('apm');
  if (!apm) return { ok: false, message: 'APM was not found.', output: '' };
  return new Promise((resolve) => {
    const child = execFile(
      apm,
      args,
      {
        cwd: folder,
        env: { ...process.env, NO_COLOR: '1', GIT_TERMINAL_PROMPT: '0', ...env },
        timeout,
        killSignal: 'SIGKILL',
        windowsHide: true,
        maxBuffer: 16 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        const output = `${stdout}${stderr}`.trim();
        if (!error) return resolve({ ok: true, message: 'Done', output });
        const reasons = output.split('\n').filter((line) => line.startsWith('[x]'));
        const message = error.killed
          ? 'APM took too long, so it was stopped.'
          : reasons.map((line) => line.slice(3).trim()).join(' ') ||
            'APM could not do it.';
        resolve({ ok: false, message, output });
      },
    );
    child.stdin?.end();
  });
}
