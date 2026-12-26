import type { Repository, ScanReport } from '@harnessia/core';
import { sum } from '@harnessia/core/sum';
import { useEffect, useRef, useState } from 'react';
import { ageInDays } from './ageInDays';
import { sessionKey } from './api';
import { describeProgress } from './describeProgress';
import { findReasons } from './findReasons';
import { moveItems } from './moveItems';
import { zoneOf } from './placeDots';
import { RepositoryDetail } from './RepositoryDetail';
import { RepositoryRow } from './RepositoryRow';
import { StatusLegend } from './StatusLegend';
import { Timeline } from './Timeline';
import type { Checks } from './useChecks';

interface Props {
  report: ScanReport;
  checks: Checks;
  /** Id of the repository the address asks for. */
  open?: string;
  onRescan: () => Promise<void>;
}

export function RepositoryList({ report, checks, open, onRescan }: Props) {
  const { checkOf, check, checkAll, checkingAll, announcement } = checks;
  const [onlyAttention, setOnlyAttention] = useState(false);
  const [zone, setZone] = useState<number>();
  const [mostActive, setMostActive] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const lastOpen = useRef(open);

  // On a narrow screen the open repository covers the list, and takes the focus with it.
  useEffect(() => {
    const before = lastOpen.current;
    lastOpen.current = open;
    // The same width as in the styles.
    if (before === open || !window.matchMedia('(max-width: 52rem)').matches) return;
    if (open) title.current?.focus();
    else document.getElementById(`repository-${before}`)?.focus({ preventScroll: true });
  }, [open]);

  const gitProblem = report.warnings.find((warning) => warning.kind === 'git-missing');
  const skills = new Map(
    [...report.skills, ...report.availableSkills].map((skill) => [skill.id, skill]),
  );
  const byDate = report.repositories.toSorted(byLastCommit);
  const repositories = mostActive ? byDate.toSorted(byActivity) : byDate;
  const readable = repositories.filter((repository) => repository.state);
  const pending = repositories.filter((one) => findReasons(one, checkOf(one)).length > 0);
  // A filter without its control on screen could not be removed.
  const isInZone = ({ state }: Repository) =>
    state?.commit && zoneOf(ageInDays(state.commit.date, report.scannedAt)) === zone;
  const hasTimeline = readable.some(({ state }) => state?.commit);
  const shown = repositories
    .filter((one) => !onlyAttention || readable.length === 0 || pending.includes(one))
    .filter((one) => zone === undefined || !hasTimeline || isInZone(one));
  const current = open ? repositories.find(({ id }) => id === open) : shown[0];

  const dots = byDate.flatMap((repository) => {
    const { id, name, state } = repository;
    if (!state?.commit) return [];
    const progress = checkOf(repository);
    return {
      id,
      name,
      date: state.commit.date,
      href: `#${sessionKey()}/repo/${id}`,
      facts: [
        ...(progress ? [describeProgress(progress)] : []),
        ...(state.modified ? ['Uncommitted changes'] : []),
      ],
      check: progress,
      modified: state.modified,
      isOpen: repository === current,
      isDimmed: !shown.includes(repository),
    };
  });

  return (
    <>
      <div className="overview">
        <div className="title">
          <h2>{describeAll(repositories.length, pending.length, Boolean(gitProblem))}</h2>
          {readable.length > 0 && (
            <button
              type="button"
              aria-disabled={checkingAll}
              onClick={() => checkAll(readable)}
            >
              Check all
            </button>
          )}
        </div>
        {gitProblem && (
          // Its message is about skills; here only the first sentence matters.
          <p className="attention" role="note">
            {gitProblem.message.split('. ')[0]?.replace(/\.?$/, '.')} Only names and paths
            are shown.
          </p>
        )}
        {repositories.length === 0 && (
          <p>Add your project folders in “Search folders”.</p>
        )}
        {readable.length > 0 && (
          <>
            <p className="count">
              Checking uses the network, with the Git credentials you already have.
            </p>
            {hasTimeline && (
              <section className="panel" aria-labelledby="last-commit">
                <div className="title">
                  <h3 id="last-commit">Last commit</h3>
                  <StatusLegend />
                </div>
                <Timeline
                  items={dots}
                  now={report.scannedAt}
                  zone={zone}
                  onZone={(chosen) =>
                    moveItems(list.current, () =>
                      setZone(chosen === zone ? undefined : chosen),
                    )
                  }
                />
              </section>
            )}
            <div className="filters">
              <button
                type="button"
                className="toggle"
                aria-pressed={onlyAttention}
                onClick={() =>
                  moveItems(list.current, () => setOnlyAttention(!onlyAttention))
                }
              >
                Needs attention ({pending.length})
              </button>
              <div className="filter">
                <label htmlFor="sort">Sort by</label>
                <select
                  id="sort"
                  value={String(mostActive)}
                  onChange={({ target }) =>
                    moveItems(list.current, () => setMostActive(target.value === 'true'))
                  }
                >
                  <option value="false">Latest commit</option>
                  <option value="true">Most active</option>
                </select>
              </div>
              <p className="count" role="status" aria-label="Shown">
                {describeShown(shown.length)}
              </p>
            </div>
            <p className="count">
              Next to each repository, its commits per week in the last year. Each one has
              its own scale.
            </p>
          </>
        )}
      </div>
      {/* Outside of what an open repository covers, or it would not be announced. */}
      <p className="count" role="status" aria-label="Checks">
        {announcement}
      </p>
      {(repositories.length > 0 || open) && (
        <div className="explorer" data-open={Boolean(open)}>
          <ul className="rows" ref={list} aria-label="Repositories">
            {shown.map((repository) => (
              <RepositoryRow
                key={repository.id}
                repository={repository}
                check={checkOf(repository)}
                isOpen={repository === current}
                gitMissing={Boolean(gitProblem)}
                scannedAt={report.scannedAt}
              />
            ))}
          </ul>
          {(current || open) && (
            <RepositoryDetail
              repository={current}
              skills={current?.skills.flatMap((id) => skills.get(id) ?? []) ?? []}
              allSkills={skills}
              agents={report.agents}
              repositories={byDate}
              base={report.base?.repository}
              gitMissing={Boolean(gitProblem)}
              check={current && checkOf(current)}
              onCheck={check}
              title={title}
              scannedAt={report.scannedAt}
              onRescan={onRescan}
            />
          )}
        </div>
      )}
    </>
  );
}

const timeOf = ({ state }: Repository) =>
  state?.commit ? Date.parse(state.commit.date) : 0;

const totalOf = ({ state }: Repository) => (state?.activity ? sum(state.activity) : -1);

const byActivity = (a: Repository, b: Repository) => totalOf(b) - totalOf(a);

const byLastCommit = (a: Repository, b: Repository) => timeOf(b) - timeOf(a);

function describeAll(total: number, pending: number, gitMissing: boolean): string {
  if (total === 0) return 'No repositories found';
  const all = total === 1 ? '1 repository' : `${total} repositories`;
  if (gitMissing) return all;
  if (pending === 0) return `${all}, nothing pending`;
  return `${pending} of ${all} ${pending === 1 ? 'needs' : 'need'} your attention`;
}

function describeShown(count: number): string {
  if (count === 0) return 'No repositories match these filters';
  return count === 1 ? '1 repository shown' : `${count} repositories shown`;
}
