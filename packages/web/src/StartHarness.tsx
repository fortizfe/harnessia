import type { Agent, Repository } from '@harnessia/core';
import { useState } from 'react';
import { StartDialog } from './StartDialog';

interface Props {
  repository: Repository;
  /** All of them, to choose the one to start from. */
  repositories: Repository[];
  agents: Agent[];
  onRescan: () => Promise<void>;
}

/** Offers to give a repository what works in another one. */
export function StartHarness({ repository, repositories, agents, onRescan }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const others = repositories.filter(({ id }) => id !== repository.id);

  function close() {
    setIsOpen(false);
    // The browser gives the focus back to the button, unless it is gone.
    if (repository.harness.isStarted) document.getElementById('repository-name')?.focus();
  }

  return (
    <>
      {!repository.harness.isStarted && others.length > 0 && (
        <section aria-labelledby="start">
          <h4 id="start">Start its harness</h4>
          <p className="count">
            Take skills, plugins and MCP servers from another repository, with a fixed
            version. APM installs them.
          </p>
          <button type="button" className="toggle" onClick={() => setIsOpen(true)}>
            Start from another repository
          </button>
        </section>
      )}
      {isOpen && (
        <StartDialog
          repository={repository}
          others={others}
          agents={agents}
          onRescan={onRescan}
          onClose={close}
        />
      )}
    </>
  );
}
