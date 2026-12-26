import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { delimiter, isAbsolute, join } from 'node:path';

/**
 * Where a program is. Found here because Windows looks first in the folder a command runs
 * in, which is one of a project.
 * shortcut: a `.cmd`, such as the one that npm installs for Claude Code on Windows, is not
 * found, as it needs a shell; support it if somebody has it.
 */
export async function findProgram(
  program: 'claude' | 'apm',
): Promise<string | undefined> {
  const name = process.platform === 'win32' ? `${program}.exe` : program;
  for (const folder of (process.env.PATH ?? '').split(delimiter)) {
    if (!isAbsolute(folder)) continue;
    const file = join(folder, name);
    try {
      await access(file, constants.X_OK);
      if ((await stat(file)).isFile()) return file;
    } catch {
      // It is not in this one.
    }
  }
  return undefined;
}
