import { readFile, realpath, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';

/** The text of a skill's SKILL.md, or undefined if it links to a file with another name. */
export async function readSkillFile(folder: string): Promise<string | undefined> {
  const file = join(folder, 'SKILL.md');
  // Skill content is untrusted: reading a pipe or a device could hang the scan.
  // A link to any other file could put its content, such as a secret, in the output.
  if (basename(await realpath(file)).toLowerCase() !== 'skill.md') return undefined;
  if (!(await stat(file)).isFile()) throw Object.assign(new Error(), { code: 'ENOENT' });
  return readFile(file, 'utf8');
}
