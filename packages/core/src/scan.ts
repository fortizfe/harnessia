import type { Dirent } from 'node:fs';
import { lstat, readdir, readFile, realpath, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { addSources } from './addSources';
import type {
  AgentAdapter,
  Installation,
  ScanResult,
  SearchFolder,
  Skill,
  Warning,
  WarningKind,
} from './model';
import { parseSkill } from './parseSkill';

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

    let text: string;
    try {
      const file = join(realPath, 'SKILL.md');
      // Skill content is untrusted: reading a pipe or a device could hang the scan.
      // A link to any other file could put its content, such as a secret, in the output.
      if (basename(await realpath(file)).toLowerCase() !== 'skill.md') {
        warn('unreadable', [path], 'SKILL.md links to a file with another name');
        return;
      }
      if (!(await stat(file)).isFile())
        throw Object.assign(new Error(), { code: 'ENOENT' });
      text = await readFile(file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        warn('missing-skill-file', [path], 'The folder has no SKILL.md');
      } else warnAccess(error, path);
      return;
    }

    const { name, summary, invalidYaml, version } = parseSkill(text, basename(path));
    if (invalidYaml)
      warn('invalid-yaml', [path], 'The SKILL.md frontmatter is not valid');
    skills.set(realPath, {
      name,
      summary,
      realPath,
      installations: [installation],
      origin: { kind: 'unknown' },
      version: version ? { value: version, source: 'metadata' } : undefined,
    });
  }

  const folders = search.folders.filter((f) => !f.problem).map((f) => f.path);
  for (const adapter of adapters) {
    const located = await adapter.locate(folders);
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

  warnings.push(...(await addSources(sorted)));
  return { skills: sorted, warnings, folders: search.folders };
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
