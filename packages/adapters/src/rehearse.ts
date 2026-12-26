import { copyFile, lstat, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import type { StartPlan, UpdateStep } from '@harnessia/core';
import { copyInside } from './copyInside';
import { hashFiles } from './hashFiles';
import { isInside } from './isInside';
import { runApm } from './runApm';

/**
 * Runs the commands in a folder outside of the repository, to know the files they change:
 * APM can tell what it would install, but not where.
 */
export async function rehearse(
  steps: UpdateStep[],
  repository: string,
  /** What APM has to find there. Without it, the folder is empty. */
  installed: string[] = [],
): Promise<StartPlan | { problem: string; output: string }> {
  const base = await mkdtemp(join(tmpdir(), 'harnessia-start-'));
  try {
    // APM names the project after its folder.
    const folder = join(base, basename(repository));
    // It only changes `.gitattributes` in what looks like a repository.
    await mkdir(join(folder, '.git'), { recursive: true });
    // Its own records stay out of those of the user, but the settings are the same.
    const env = { APM_HOME: join(base, 'home') };
    await mkdir(env.APM_HOME);
    const settings = join(process.env.APM_HOME || join(homedir(), '.apm'), 'config.json');
    await copyFile(settings, join(env.APM_HOME, 'config.json')).catch(() => {});

    await copyInside(repository, installed, folder);
    const before = await hashFiles(folder);

    let output = '';
    for (const { command } of steps) {
      const result = await runApm(command.slice(1), folder, { env });
      output += `${result.output}\n`;
      if (!result.ok) return { problem: result.message, output };
    }

    const files: StartPlan['files'] = [];
    const after = await hashFiles(folder);
    for (const [path, hash] of after) {
      const old = before.get(path);
      if (old !== hash)
        files.push({ path, state: old ? 'changed' : await stateOf(path, repository) });
    }
    for (const path of before.keys())
      if (!after.has(path)) files.push({ path, state: 'removed' });
    return { steps, files: files.sort((a, b) => a.path.localeCompare(b.path)), output };
  } finally {
    await rm(base, { recursive: true, force: true });
  }
}

async function stateOf(path: string, repository: string) {
  const isThere = (file: string) =>
    lstat(file).then(
      () => true,
      () => false,
    );
  const file = join(repository, path);
  let closest = file;
  while (!(await isThere(closest))) closest = dirname(closest);
  // Through a link it would write out of the repository.
  if (!(await isInside(closest, repository))) return 'taken';
  if (closest !== file) return 'new';
  // APM adds to the settings files, and refuses to replace a skill or a plugin.
  return /(^|\/)(skills|plugins)\//.test(path) ? 'taken' : 'changed';
}
