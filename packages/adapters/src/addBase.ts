import { findPublished, type Saved, type ScanResult } from '@harnessia/core';
import { createComparison } from './createComparison';
import { findBaseProblem } from './findBaseProblem';
import { inBatches } from './inBatches';
import { listBaseParts } from './listBaseParts';
import { toStartPart } from './Part';
import { wholePart } from './wholePart';

/**
 * Adds what the chosen base offers and how the other repositories are against it. It is
 * still the base if it cannot be used.
 */
export async function addBase(
  result: ScanResult,
  { base: path, excluded = [] }: Saved,
): Promise<ScanResult> {
  if (!path) return result;
  const repository = result.repositories.find((one) => one.path === path);
  const others = result.repositories.filter((one) => one !== repository);
  const base = {
    path,
    parts: [],
    projects: [],
    excluded: others.flatMap((one) => (excluded.includes(one.path) ? one.id : [])),
  };
  if (!repository) {
    const problem =
      'It is not in the last scan. Add its folder to the search folders, or choose another.';
    return { ...result, base: { ...base, problem } };
  }
  const problem = await findBaseProblem(repository);
  if (problem)
    return { ...result, base: { ...base, repository: repository.id, problem } };

  const [published, parts] = await Promise.all([
    findPublished(path, path),
    listBaseParts(repository),
  ]);
  const projects = await inBatches(
    others.filter((one) => !excluded.includes(one.path)),
    createComparison(repository, parts, wholePart(repository, published)),
  );
  return {
    ...result,
    base: {
      ...base,
      repository: repository.id,
      ...('reason' in published && { unpublished: published.reason }),
      parts: parts.map(toStartPart),
      projects: projects.map((one) => ({
        ...one,
        updates: one.updates.map(toStartPart),
      })),
    },
  };
}
