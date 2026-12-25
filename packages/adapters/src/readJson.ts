import { readFile } from 'node:fs/promises';

/** The fields of a JSON object we do not control: every value must be checked. */
export type Fields = Record<string, unknown>;

export const asFields = (value: unknown): Fields =>
  typeof value === 'object' && value !== null ? (value as Fields) : {};

export const asText = (value: unknown): string | undefined =>
  typeof value === 'string' && value ? value : undefined;

/** Undefined when the file does not exist or is not valid. */
export async function readJson(path: string): Promise<Fields | undefined> {
  try {
    return asFields(JSON.parse(await readFile(path, 'utf8')));
  } catch {
    return undefined;
  }
}
