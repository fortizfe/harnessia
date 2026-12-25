import { mkdir, readFile, realpath, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { SearchFolder, Warning } from './model';

// biome-ignore format: one line reads better
const USUAL = ['Repositories', 'Projects', 'Developer', 'dev', 'code', 'src', 'git', 'workspace'];

/**
 * The folders to look for projects in. `file` is the configuration of Harnessia, the only
 * file it ever writes.
 */
export function createSearchFolders(options: {
  home: string;
  /** The folder the command runs in. */
  current: string;
  file: string;
}) {
  const { home, file } = options;
  let saving: Promise<unknown> = Promise.resolve();

  /** Gives the real path of a folder inside the home, or the reason to refuse it. */
  async function check(typed: string): Promise<{ path: string } | { problem: string }> {
    const text = typed.trim();
    const expanded = /^~(?=$|[\\/])/.test(text) ? join(home, text.slice(1)) : text;
    if (!isAbsolute(expanded)) return { problem: 'Enter a full path, such as ~/code.' };
    const outside = { problem: 'This folder is outside your home folder.' };
    try {
      const realHome = await realpath(home);
      // Before touching the disk: on Windows, opening \\server\share contacts that server.
      if (!isInside(expanded, home) && !isInside(expanded, realHome)) return outside;
      const path = await realpath(expanded);
      if (!isInside(path, realHome)) return outside;
      if (!(await stat(path)).isDirectory()) return { problem: 'This is not a folder.' };
      return { path };
    } catch (error) {
      const missing = (error as NodeJS.ErrnoException).code === 'ENOENT';
      return { problem: `This folder ${missing ? 'does not exist' : 'cannot be read'}.` };
    }
  }

  async function readSaved(): Promise<{ paths: string[]; warnings: Warning[] }> {
    let text: string | undefined;
    try {
      text = await readFile(file, 'utf8');
      const folders: unknown = JSON.parse(text)?.folders;
      if (Array.isArray(folders) && folders.every((path) => typeof path === 'string')) {
        return { paths: folders, warnings: [] };
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return { paths: await findUsual(), warnings: [] };
      }
    }
    const message =
      'The configuration of Harnessia is not valid. The usual folders are used.';
    return {
      paths: await findUsual(),
      warnings: [{ kind: 'invalid-config', paths: [file], message }],
    };
  }

  /** Real paths, once each, whatever way they are written in the file. */
  async function readFolders(): Promise<{
    folders: SearchFolder[];
    warnings: Warning[];
  }> {
    const { paths, warnings } = await readSaved();
    const folders = new Map<string, SearchFolder>();
    for (const saved of paths) {
      const result = await check(saved);
      if ('path' in result) folders.set(result.path, { path: result.path });
      else {
        folders.set(saved, { path: saved, problem: result.problem });
        warnings.push({ kind: 'search-folder', paths: [saved], message: result.problem });
      }
    }
    return { folders: [...folders.values()], warnings };
  }

  async function findUsual(): Promise<string[]> {
    const checked = await Promise.all(USUAL.map((name) => check(join(home, name))));
    // On a disk that ignores case, two names could be the same folder.
    const paths = checked.flatMap((result) => ('path' in result ? [result.path] : []));
    return [...new Set(paths)].sort();
  }

  /** One change at a time, so that none is lost. */
  function change<T>(edit: () => Promise<T>): Promise<T> {
    const result = saving.then(edit);
    saving = result.catch(() => {});
    return result;
  }

  async function save(folders: string[]) {
    await mkdir(dirname(file), { recursive: true });
    // Renaming replaces the file at once: a crash never leaves half of it.
    const temporary = `${file}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify({ folders }, null, 2)}\n`, {
      mode: 0o600,
    });
    await rename(temporary, file);
  }

  return {
    async list(): Promise<{ folders: SearchFolder[]; warnings: Warning[] }> {
      const { folders, warnings } = await readFolders();
      const current = await realpath(options.current).catch(() => options.current);
      const realHome = await realpath(home).catch(() => home);
      // Above the home there is nothing to look for: only the home is searched.
      const path = isInside(realHome, current) ? realHome : current;
      if (!folders.some((folder) => folder.path === path))
        folders.push({ path, current: true });
      return { folders, warnings };
    },

    /** Gives the reason when the folder is refused. */
    add(typed: string): Promise<string | undefined> {
      return change(async () => {
        const result = await check(typed);
        if ('problem' in result) return result.problem;
        const paths = (await readFolders()).folders.map((folder) => folder.path);
        if (paths.includes(result.path)) return 'This folder is already in the list.';
        await save([...paths, result.path]);
        return undefined;
      });
    },

    remove(path: string): Promise<void> {
      return change(async () => {
        const paths = (await readFolders()).folders.map((folder) => folder.path);
        await save(paths.filter((saved) => saved !== path));
      });
    },
  };
}

function isInside(path: string, folder: string): boolean {
  const way = relative(folder, resolve(path));
  return way !== '..' && !way.startsWith(`..${sep}`) && !isAbsolute(way);
}
