import { readFile, realpath } from 'node:fs/promises';
import { dirname, join, posix } from 'node:path';
import type { Origin } from './model';
import { publicUrl, repositoryName } from './publicUrl';

/** The origin that `npx skills` wrote down for a skill, if any. */
export async function readSkillLock(realPath: string): Promise<Origin | undefined> {
  const folder = dirname(realPath);
  const file = join(dirname(folder), '.skill-lock.json');

  for (const [name, entry] of await readEntries(file)) {
    const target = await realpath(join(folder, name)).catch(() => undefined);
    if (target !== realPath) continue;

    const { source, sourceUrl, skillPath } = (entry ?? {}) as Record<string, unknown>;
    const url = typeof sourceUrl === 'string' ? publicUrl(sourceUrl) : undefined;
    const label = typeof source === 'string' ? publicUrl(source) : undefined;
    const declared = (url && repositoryName(url)) ?? label;
    // Inside the repository; empty when it is the repository itself.
    const inside =
      typeof skillPath === 'string'
        ? { folder: posix.dirname(skillPath).replace(/^\.$/, '') }
        : {};
    if (declared) return { kind: 'declared', name: declared, file, url, ...inside };
  }
  return undefined;
}

async function readEntries(file: string): Promise<[string, unknown][]> {
  try {
    const { skills } = JSON.parse(await readFile(file, 'utf8'));
    return Object.entries(skills ?? {});
  } catch {
    return [];
  }
}
