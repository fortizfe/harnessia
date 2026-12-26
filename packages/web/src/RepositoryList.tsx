import type { ScanReport } from '@harnessia/core';
import { RepositoryCard } from './RepositoryCard';
import { useChecks } from './useChecks';

export function RepositoryList({ report }: { report: ScanReport }) {
  const { checkOf, check, checkAll, checkingAll, announcement } = useChecks();
  const { repositories } = report;
  const gitProblem = report.warnings.find((warning) => warning.kind === 'git-missing');
  const skills = new Map(
    [...report.skills, ...report.availableSkills].map((skill) => [skill.id, skill]),
  );
  const readable = repositories.filter((repository) => repository.state);

  return (
    <>
      <div className="title">
        <h2>Repositories</h2>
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
      <p className="count">
        {repositories.length === 1
          ? '1 repository'
          : `${repositories.length} repositories`}
      </p>
      {gitProblem && (
        // Its message is about skills; here only the first sentence matters.
        <p className="attention" role="note">
          {gitProblem.message.split('. ')[0]?.replace(/\.?$/, '.')} Only names and paths
          are shown.
        </p>
      )}
      {readable.length > 0 && (
        <p className="count">
          Checking uses the network, with the Git credentials you already have.
        </p>
      )}
      <p className="count" role="status" aria-label="Checks">
        {announcement}
      </p>
      {repositories.length === 0 && (
        <p>
          No repositories found. Add your project folders in “Search folders”, under
          Skills.
        </p>
      )}
      <ul className="repositories" aria-label="Repositories">
        {repositories.map((repository) => (
          <RepositoryCard
            key={repository.id}
            repository={repository}
            skills={repository.skills.flatMap((id) => skills.get(id) ?? [])}
            gitMissing={Boolean(gitProblem)}
            check={checkOf(repository)}
            onCheck={() => check(repository)}
          />
        ))}
      </ul>
    </>
  );
}
