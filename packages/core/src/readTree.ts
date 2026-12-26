import { posix } from 'node:path';
import { runGit } from './runGit';

/** The files of a commit, without taking them out to the disk. */
export interface Tree {
  /** Its whole id. */
  commit: string;
  /** By path. What is behind a link of an agent is here too, under the path of the link. */
  files: Map<string, { hash: string; size: number }>;
  /** Hash of each link of an agent to something that the commit does not have. */
  outside: Map<string, string>;
  /** Undefined when the commit does not have it. */
  read(path: string): Promise<string | undefined>;
}

/** Where agents look for something: other links are not worth following. */
const OF_AGENTS =
  /(^|\/)\.(agents|claude|codex|cursor|gemini|github)(\/|$)|^(CLAUDE|AGENTS|GEMINI)[^/]*\.md$|^\.mcp\.json$/;

/** Undefined when the commit is not in this clone. */
export async function readTree(
  repository: string,
  name: string,
): Promise<Tree | undefined> {
  const git = (...args: string[]) => runGit(args, { repository });
  const verify = ['rev-parse', '--verify', '--quiet', '--end-of-options'];
  const commit = (await git(...verify, `${name}^{commit}`).catch(() => '')).trim();
  if (!commit) return undefined;

  const files: Tree['files'] = new Map();
  const links = new Map<string, string>();
  // Each entry is `mode type hash size<TAB>path`, with spaces before the size.
  for (const entry of (await git('ls-tree', '-rlz', '--full-tree', commit)).split('\0')) {
    const [mode, type, hash = '', size] = entry.split('\t', 1)[0]?.split(/ +/) ?? [];
    const path = entry.slice(entry.indexOf('\t') + 1);
    if (type !== 'blob') continue;
    if (mode !== '120000') files.set(path, { hash, size: Number(size) });
    else if (OF_AGENTS.test(path)) links.set(path, hash);
  }

  const readBlob = (hash: string) => git('cat-file', 'blob', hash);
  const outside: Tree['outside'] = new Map();
  const own = [...files];
  for (const [link, hash] of links) {
    const target = posix.join(posix.dirname(link), await readBlob(hash));
    const inside = own.filter(
      ([path]) => path === target || path.startsWith(`${target}/`),
    );
    // shortcut: a link to another link counts as outside; follow it if someone has one.
    if (inside.length === 0) outside.set(link, hash);
    for (const [path, file] of inside) files.set(link + path.slice(target.length), file);
  }

  return {
    commit,
    files,
    outside,
    async read(path) {
      const file = files.get(path);
      return file && readBlob(file.hash);
    },
  };
}
