import type { Repository, ScanReport } from '@harnessia/core';
import { useEffect, useRef, useState } from 'react';
import { moveItems } from './moveItems';
import { needsAttention } from './needsAttention';
import { RepositoryDetail } from './RepositoryDetail';
import { RepositoryRow } from './RepositoryRow';
import { useChecks } from './useChecks';

interface Props {
  report: ScanReport;
  /** Id of the repository the address asks for. */
  open?: string;
}

export function RepositoryList({ report, open }: Props) {
  const { checkOf, check, checkAll, checkingAll, announcement } = useChecks();
  const [onlyAttention, setOnlyAttention] = useState(false);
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
  const repositories = report.repositories.toSorted(byLastCommit);
  const readable = repositories.filter((repository) => repository.state);
  const pending = repositories.filter((one) => needsAttention(one, checkOf(one)));
  const shown = onlyAttention ? pending : repositories;
  const current = open ? repositories.find(({ id }) => id === open) : shown[0];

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
              <p className="count" role="status" aria-label="Shown">
                {describeShown(shown.length)}
              </p>
            </div>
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
              gitMissing={Boolean(gitProblem)}
              check={current && checkOf(current)}
              onCheck={check}
              title={title}
            />
          )}
        </div>
      )}
    </>
  );
}

const timeOf = ({ state }: Repository) =>
  state?.commit ? Date.parse(state.commit.date) : 0;

const byLastCommit = (a: Repository, b: Repository) => timeOf(b) - timeOf(a);

function describeAll(total: number, pending: number, gitMissing: boolean): string {
  if (total === 0) return 'No repositories found';
  const all = total === 1 ? '1 repository' : `${total} repositories`;
  if (gitMissing) return all;
  if (pending === 0) return `${all}, nothing pending`;
  return `${pending} of ${all} ${pending === 1 ? 'needs' : 'need'} your attention`;
}

function describeShown(count: number): string {
  if (count === 0) return 'No repositories match this filter';
  return count === 1 ? '1 repository shown' : `${count} repositories shown`;
}
