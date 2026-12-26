import { idOf } from './idOf';
import type { Skill } from './model';
import { parseSkill } from './parseSkill';
import { readSkillFile } from './readSkillFile';

/**
 * The skill in a folder, still with no installations, or undefined if its SKILL.md links
 * to a file with another name. Rejects if it cannot be read.
 */
export async function createSkill(
  realPath: string,
  folderName: string,
): Promise<{ skill: Skill; invalidYaml: boolean } | undefined> {
  const text = await readSkillFile(realPath);
  if (text === undefined) return undefined;
  const { name, summary, invalidYaml, version, tokens } = parseSkill(text, folderName);
  const skill: Skill = {
    id: idOf(realPath),
    name,
    summary,
    realPath,
    tokens,
    installations: [],
    origin: { kind: 'unknown' },
    version: version ? { value: version, source: 'metadata' } : undefined,
  };
  return { skill, invalidYaml };
}
