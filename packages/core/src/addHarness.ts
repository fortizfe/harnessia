import { lstat, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { AgentAdapter, Instruction, Repository, Warning } from './model';

/** Fills in what else each agent finds in each repository. */
export async function addHarness(
  repositories: Repository[],
  adapters: AgentAdapter[],
): Promise<Warning[]> {
  /** A file of the user is read for every repository: one warning is enough. */
  const warnings = new Map<string, Warning>();

  for (const { path: root, harness } of repositories) {
    harness.isStarted = await lstat(join(root, 'apm.yml')).then(
      () => true,
      () => false,
    );
    const instructions = new Map<string, Instruction>();
    for (const { id, readHarness } of adapters) {
      const found = await readHarness?.(root);
      for (const path of found?.instructions ?? []) {
        const known = instructions.get(path);
        if (known) {
          known.agents.push(id);
          continue;
        }
        const size = await stat(path).then(
          (stats) => stats.size,
          () => undefined,
        );
        // Deleted while we look.
        if (size !== undefined) instructions.set(path, { path, size, agents: [id] });
      }
      harness.plugins.push(...(found?.plugins ?? []));
      harness.servers.push(...(found?.servers ?? []));
      harness.hooks.push(...(found?.hooks ?? []));
      for (const warning of found?.warnings ?? [])
        warnings.set(warning.paths.join('\n'), warning);
    }
    harness.instructions.push(...instructions.values());
  }
  return [...warnings.values()];
}
