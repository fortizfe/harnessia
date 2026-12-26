import type { ScanReport } from '@harnessia/core';
import { sessionKey } from './api';
import { BaseForm } from './BaseForm';
import { BaseParts } from './BaseParts';
import { CheckStatus } from './CheckStatus';
import { TeamMap } from './TeamMap';
import type { Checks } from './useChecks';

interface Props {
  report: ScanReport;
  checks: Checks;
  onRescan: () => Promise<void>;
}

/** The harness that a team has agreed on. */
export function TeamView({ report, checks, onRescan }: Props) {
  const { base, repositories } = report;
  const repository = repositories.find(({ id }) => id === base?.repository);
  const check = repository && checks.checkOf(repository);
  const hasNews = check && 'result' in check && check.result?.status === 'updates';
  const commit = repository?.state?.commit;

  return (
    <>
      <div className="title">
        <h2>{base ? 'The base of your team' : 'Choose the base of your team'}</h2>
        {repository?.state && (
          <button
            type="button"
            aria-disabled={check && 'pending' in check}
            onClick={() => checks.check(repository)}
          >
            Check <span className="visually-hidden">{repository.name}</span>
          </button>
        )}
      </div>
      <p>
        It is a repository with the skills, plugins and MCP servers that you have agreed
        on, listed in its <code>apm.yml</code>. New projects can start from it, and here
        you see which of the others follow it. Choosing it changes no repository.
      </p>
      {base && (
        <section className="panel team-base" aria-labelledby="base-name">
          <h3 id="base-name">
            {repository ? (
              <a href={`#${sessionKey()}/repo/${repository.id}`}>{repository.name}</a>
            ) : (
              <code>{base.path}</code>
            )}
          </h3>
          {commit && (
            <p className="count">
              Commit <code>{commit.id.slice(0, 7)}</code> · {commit.subject}
            </p>
          )}
          {base.problem && <p className="attention">{base.problem}</p>}
          {base.unpublished && (
            <p className="attention">
              This may not be the version that your team has. {base.unpublished}
            </p>
          )}
          {hasNews && (
            <p className="attention">
              Its remote has something new, so this may not be the version of your team.
              Update it with Git.
            </p>
          )}
          {check && <CheckStatus check={check} />}
          {!base.problem && <BaseParts parts={base.parts} />}
        </section>
      )}
      <BaseForm
        repositories={repositories}
        base={base?.repository}
        isChosen={base !== undefined}
        onRescan={onRescan}
      />
      {base && !base.problem && (
        <TeamMap
          base={base}
          repositories={repositories}
          scannedAt={report.scannedAt}
          onRescan={onRescan}
        />
      )}
    </>
  );
}
