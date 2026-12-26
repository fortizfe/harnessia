import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

/** A file, the first of several that has something, or all with an ending in a folder. */
export type InstructionPlace = string | string[] | { folder: string; ending: string };

export async function findInstructions(places: InstructionPlace[]): Promise<string[]> {
  const found = await Promise.all(places.map(findPlace));
  return found.flat();
}

async function findPlace(place: InstructionPlace): Promise<string[]> {
  if (typeof place === 'string') return (await hasText(place)) ? [place] : [];
  if (Array.isArray(place)) {
    for (const file of place) if (await hasText(file)) return [file];
    return [];
  }
  const entries = await readdir(place.folder, {
    recursive: true,
    withFileTypes: true,
  }).catch(() => []);
  const files = entries
    .filter((entry) => !entry.isDirectory() && entry.name.endsWith(place.ending))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
  return findInstructions(files);
}

const hasText = (file: string) =>
  stat(file).then(
    (stats) => stats.isFile() && stats.size > 0,
    () => false,
  );
