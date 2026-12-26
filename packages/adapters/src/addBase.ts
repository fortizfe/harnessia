import { findPublished, type ScanResult } from '@harnessia/core';
import { findBaseProblem } from './findBaseProblem';
import { listBaseParts } from './listBaseParts';

/** Adds what the chosen base offers. It is still the base if it cannot be used. */
export async function addBase(result: ScanResult, path?: string): Promise<ScanResult> {
  if (!path) return result;
  const repository = result.repositories.find((one) => one.path === path);
  const problem = repository
    ? await findBaseProblem(repository)
    : 'It is not in the last scan. Add its folder to the search folders, or choose another.';
  const base = { path, ...(repository && { repository: repository.id }) };
  if (problem) return { ...result, base: { ...base, problem, parts: [] } };

  const [published, parts] = await Promise.all([
    findPublished(path, path),
    listBaseParts(path),
  ]);
  return {
    ...result,
    base: {
      ...base,
      ...('reason' in published && { unpublished: published.reason }),
      parts: parts.map(({ reference, server, ...part }) => part),
    },
  };
}
