import type { SkillDocument } from './model';
import { parseSkill } from './parseSkill';
import { readSkillFile } from './readSkillFile';

/** What the detail of a skill shows, or undefined if it is no longer there. */
export async function readSkillDocument(
  realPath: string,
): Promise<SkillDocument | undefined> {
  let text: string | undefined;
  try {
    text = await readSkillFile(realPath);
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === 'ENOENT' || code === 'ENOTDIR') return undefined;
    throw error;
  }
  if (text === undefined) throw new Error('SKILL.md links to a file with another name');
  const { metadata, body, invalidYaml } = parseSkill(text, '');
  return { metadata, body, invalidYaml };
}
