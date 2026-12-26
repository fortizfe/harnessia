import type { Dirent } from 'node:fs';
import { lstat, readdir, realpath, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { addHarness } from './addHarness';
import { addLoaded } from './addLoaded';
import { addSources } from './addSources';
import { createSkill } from './createSkill';
import { findRepeated } from './findRepeated';
import { hashFolder } from './hashFolder';
import { mergeRoots } from './mergeRoots';
import type {
  Agent,
  AgentAdapter,
  Installation,
  ScanResult,
  SearchFolder,
  Skill,
  Usage,
  Warning,
  WarningKind,
} from './model';

export async function scan(
  adapters: AgentAdapter[],
  search: { folders: SearchFolder[]; warnings: Warning[] } = {
    folders: [],
    warnings: [],
  },
): Promise<ScanResult> {
  const skills = new Map<string, Skill>();
  const warnings: Warning[] = [...search.warnings];
  const warn = (kind: WarningKind, paths: string[], message: string) => {
    warnings.push({ kind, paths, message });
  };
  const warnAccess = (error: unknown, path: string) => {
    const { code } = error as NodeJS.ErrnoException;
    if (code === 'ENOENT') warn('broken-link', [path], 'The link target does not exist');
    else if (code === 'ELOOP') warn('circular-link', [path], 'The link points to itself');
    else warn('unreadable', [path], `Cannot be read (${code})`);
  };

  async function listEntries(root: string): Promise<Dirent[]> {
    try {
      return await readdir(root, { withFileTypes: true });
    } catch (error) {
      // A missing folder is normal; a link to a missing folder is not.
      const missing = (error as NodeJS.ErrnoException).code === 'ENOENT';
      if (!missing || (await isLink(root))) warnAccess(error, root);
      return [];
    }
  }

  async function add(path: string, installations: Installation[]) {
    let realPath: string;
    try {
      realPath = await realpath(path);
      if (!(await stat(realPath)).isDirectory()) return;
    } catch (error) {
      warnAccess(error, path);
      return;
    }

    const known = skills.get(realPath);
    if (known) {
      known.installations.push(...installations);
      return;
    }

    let created: Awaited<ReturnType<typeof createSkill>>;
    try {
      created = await createSkill(realPath, basename(path));
      if (!created) {
        warn('unreadable', [path], 'SKILL.md links to a file with another name');
        return;
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        warn('missing-skill-file', [path], 'The folder has no SKILL.md');
      } else warnAccess(error, path);
      return;
    }

    if (created.invalidYaml)
      warn('invalid-yaml', [path], 'The SKILL.md frontmatter is not valid');
    created.skill.installations.push(...installations);
    skills.set(realPath, created.skill);
  }

  const folders = search.folders.filter((f) => !f.problem).map((f) => f.path);
  const found: string[] = [];
  const agents: Agent[] = [];
  const usages = new Map<
    string,
    (name: string, installation: Installation) => Usage | undefined
  >();
  const roots: Parameters<typeof mergeRoots>[0] = [];
  for (const adapter of adapters) {
    const located = await adapter.locate(folders);
    found.push(...(located.repositories ?? []));
    warnings.push(...located.warnings);
    const { id, name } = adapter;
    const usageOf = await adapter.readUsage?.();
    if (usageOf) usages.set(id, usageOf);
    agents.push({
      id,
      name,
      isConfigured: located.isConfigured ?? false,
      hasUsage: usageOf !== undefined,
    });
    roots.push(...located.roots.map((root) => ({ agent: adapter.id, root })));
  }

  for (const { path, isSkill, skip, uses } of mergeRoots(roots)) {
    const install = (at: string) =>
      add(
        at,
        uses.map((use) => ({ path: at, ...use })),
      );
    if (isSkill) {
      await install(path);
      continue;
    }
    // Sorted so that the same disk always gives the same output.
    const entries = (await listEntries(path)).sort((a, b) => compare(a.name, b.name));
    for (const entry of entries) {
      if (entry.name.startsWith('.') || skip.has(entry.name)) continue;
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      await install(join(path, entry.name));
    }
  }

  const sorted = [...skills.values()].sort(
    (a, b) => compare(a.name, b.name) || compare(a.realPath, b.realPath),
  );
  for (const skill of sorted) {
    for (const installation of skill.installations)
      skill.usage ??= usages.get(installation.agent)?.(skill.name, installation);
  }
  for (const same of Map.groupBy(sorted, ({ name }) => name).values()) {
    if (same.length < 2) continue;
    // One that cannot be read counts as different.
    for (const skill of same)
      skill.content = await hashFolder(skill.realPath).catch(() => undefined);
  }
  warnings.push(...findRepeated(sorted));

  const sources = await addSources(sorted, found);
  warnings.push(...sources.warnings);
  warnings.push(...(await addLoaded(sources.repositories, sorted, adapters)));
  warnings.push(...(await addHarness(sources.repositories, adapters)));
  return {
    agents,
    skills: sorted,
    warnings,
    folders: search.folders,
    repositories: sources.repositories,
    availableSkills: sources.availableSkills.sort(
      (a, b) => compare(a.name, b.name) || compare(a.realPath, b.realPath),
    ),
  };
}

async function isLink(path: string): Promise<boolean> {
  try {
    return (await lstat(path)).isSymbolicLink();
  } catch {
    return false;
  }
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
