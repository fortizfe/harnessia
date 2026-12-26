import { readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { hashFile } from './hashFile';

/** Git, and the downloads and records of APM that it ignores. */
const OWN = ['.git', 'apm_modules', '.apm-local'];

/** The files of a folder where APM has run, with their hashes. */
export async function hashFiles(folder: string): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  for (const entry of await readdir(folder, { recursive: true, withFileTypes: true })) {
    const path = relative(folder, join(entry.parentPath, entry.name));
    if (entry.isDirectory() || OWN.includes(path.split(sep)[0] ?? '')) continue;
    files.set(path.replaceAll(sep, '/'), await hashFile(join(folder, path)));
  }
  return files;
}
