import type { Dirent } from 'node:fs';
import { lstat, readdir, realpath, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { addSources } from './addSources';
import { createSkill } from './createSkill';
import type {
  AgentAdapter,
  Installation,
  ScanResult,
  SearchFolder,
  Skill,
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

  async function add(installation: Installation) {
    const { path } = installation;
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
      known.installations.push(installation);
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
    created.skill.installations.push(installation);
    skills.set(realPath, created.skill);
  }

  const folders = search.folders.filter((f) => !f.problem).map((f) => f.path);
  const found: string[] = [];
  for (const adapter of adapters) {
    const located = await adapter.locate(folders);
    found.push(...(located.repositories ?? []));
    warnings.push(...located.warnings);
    for (const { path, skip = [], isSkill, ...details } of located.roots) {
      const found = { ...details, agent: adapter.id };
      if (isSkill) {
        await add({ path, ...found });
        continue;
      }
      // Sorted so that the same disk always gives the same output.
      const entries = (await listEntries(path)).sort((a, b) => compare(a.name, b.name));
      for (const entry of entries) {
        if (entry.name.startsWith('.') || skip.includes(entry.name)) continue;
        if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
        await add({ path: join(path, entry.name), ...found });
      }
    }
  }

  const sorted = [...skills.values()].sort(
    (a, b) => compare(a.name, b.name) || compare(a.realPath, b.realPath),
  );
  for (const [name, same] of Map.groupBy(sorted, (skill) => skill.name)) {
    if (same.length < 2) continue;
    const paths = same.map((skill) => skill.realPath);
    warn('duplicate-name', paths, `Different skills are named "${name}"`);
  }

  const sources = await addSources(sorted, found);
  warnings.push(...sources.warnings);
  return {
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
