import type { Base, PartState, Repository, StartPart } from '@harnessia/core';
import { followsBase } from './followsBase';

/** What is said of a part of the base in a repository. Up to date when it is only a name. */
export type ReportPart = Pick<StartPart, 'kind' | 'name'> & Omit<PartState, 'part'>;

/** The map of a team, for others to read: its format is in the README. */
export interface TeamReport {
  version: 1;
  scannedAt: string;
  base: {
    name: string;
    commit?: { id: string; date: string };
    /** Why the rest of the team may not have that commit. */
    unpublished?: string;
  };
  summary: { repositories: number; following: number; excluded: number };
  repositories: {
    name: string;
    followsBase: boolean;
    /** Why it cannot be compared. */
    problem?: string;
    parts: ReportPart[];
    /** Packages and servers that are not of the base. */
    extras: number;
  }[];
}

/** Without a remote it is that of its folder, which in a home is the user. */
const nameOf = (repository?: Repository) =>
  /^(\/Users|\/home|[A-Z]:\\Users)[\\/][^\\/]+$/i.test(repository?.path ?? '')
    ? 'Home folder'
    : (repository?.name ?? '');

/** Copies one by one the fields that can leave this computer: no paths, users or keys. */
export function toReport(
  base: Base,
  repositories: Repository[],
  scannedAt: string,
): TeamReport {
  const byId = new Map(repositories.map((one) => [one.id, one]));
  const parts = new Map(base.parts.map((one) => [one.id, one]));
  const own = byId.get(base.repository ?? '');
  const commit = own?.state?.commit;
  const projects = base.projects.map((project) => ({
    name: nameOf(byId.get(project.repository)),
    followsBase: followsBase(project),
    ...(project.problem && { problem: project.problem }),
    parts: project.parts.map(({ part, isMissing, outdated, modified, unknown }) => ({
      kind: parts.get(part)?.kind ?? 'package',
      name: parts.get(part)?.name ?? '',
      ...(isMissing && { isMissing }),
      ...(outdated && { outdated }),
      ...(modified && { modified }),
      ...(unknown && { unknown }),
    })),
    extras: project.extras,
  }));
  return {
    version: 1,
    scannedAt,
    base: {
      name: own?.name ?? '',
      ...(commit && { commit: { id: commit.id, date: commit.date } }),
      ...(base.unpublished && { unpublished: base.unpublished }),
    },
    summary: {
      repositories: projects.length,
      following: projects.filter((one) => one.followsBase).length,
      excluded: base.excluded.length,
    },
    repositories: projects,
  };
}
