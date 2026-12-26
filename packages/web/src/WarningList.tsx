import type { Warning } from '@harnessia/core';
import { useRef, useState } from 'react';
import { PluginCopies } from './PluginCopies';
import { UpdateDialog } from './UpdateDialog';

interface Props {
  warnings: Warning[];
  onRescan: () => Promise<void>;
}

export function WarningList({ warnings, onRescan }: Props) {
  const [chosen, setChosen] = useState<Warning['plugin']>();
  const title = useRef<HTMLElement>(null);

  function close() {
    setChosen(undefined);
    // The browser gives the focus back to the button, unless it is gone. Then it stays in
    // the closed dialog or nowhere, and maybe there are no warnings either.
    const focused = document.activeElement;
    if (focused && focused !== document.body && !focused.closest('dialog')) return;
    const next = title.current ?? document.querySelector<HTMLElement>('.notes summary');
    next?.focus();
  }

  return (
    <>
      {warnings.length > 0 && (
        <details className="warnings">
          <summary ref={title}>Warnings ({warnings.length})</summary>
          <ul>
            {warnings.map((warning) => (
              <li key={`${warning.kind} ${warning.paths.join(' ')}`}>
                <span>{warning.message}</span>
                {warning.plugin ? (
                  <PluginCopies
                    plugin={warning.plugin}
                    onUpdate={() => setChosen(warning.plugin)}
                  />
                ) : (
                  warning.paths.map((path) => <code key={path}>{path}</code>)
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {chosen && (
        <UpdateDialog
          plugin={chosen}
          warnings={warnings}
          onRescan={onRescan}
          onClose={close}
        />
      )}
    </>
  );
}
