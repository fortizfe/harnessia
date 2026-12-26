import { join } from 'node:path';
import type { Repository } from '@harnessia/core';
import { readYaml } from './readYaml';

/** What a repository lacks to be the base of a team, if anything. */
export async function findBaseProblem({
  path,
  url,
  harness,
}: Repository): Promise<string | undefined> {
  if (!harness.isStarted) return 'It has no apm.yml.';
  if (!url) return 'It has no remote.';
  return (await readYaml(join(path, 'apm.yml')))
    ? undefined
    : 'Its apm.yml is not valid.';
}
