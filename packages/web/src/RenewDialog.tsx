import type { BaseProject } from '@harnessia/core';
import { useState } from 'react';
import { PlanDialog } from './PlanDialog';
import { StartParts } from './StartParts';
import { toggle } from './toggle';

interface Props {
  project: BaseProject;
  /** Name of its repository. */
  name: string;
  onRescan: () => Promise<void>;
  onClose: () => void;
}

/** Chooses what to bring up to date with the base, and explains what is not corrected. */
export function RenewDialog({ project, name, onRescan, onClose }: Props) {
  const { repository, updates, parts } = project;
  const available = updates.filter(({ reason }) => !reason).map(({ id }) => id);
  const [chosen, setChosen] = useState(() => new Set(available));
  const modified = [...new Set(parts.flatMap((one) => one.modified ?? []))];

  return (
    <PlanDialog
      title={`Bring ${name} up to date`}
      name={name}
      url={`/api/base/projects/${repository}/update`}
      body={{ parts: [...chosen] }}
      isReady={available.length > 0 ? chosen.size > 0 : undefined}
      done={`Done. The map shows how ${name} is now`}
      onRescan={onRescan}
      onClose={onClose}
    >
      {updates.length > 0 && (
        <StartParts
          parts={updates}
          chosen={chosen}
          onChange={(id) => setChosen(toggle(chosen, id))}
        />
      )}
      {modified.length > 0 && (
        <section aria-labelledby="by-hand">
          <h3 id="by-hand">Changed by hand</h3>
          <p>
            Harnessia does not correct these files. If the change is good for everybody,
            take it to the base. If it is not, restore them with Git.
          </p>
          <ul className="files">
            {modified.map((path) => (
              <li key={path}>
                <code>{path}</code>
              </li>
            ))}
          </ul>
        </section>
      )}
    </PlanDialog>
  );
}
