import type { Warning } from '@harnessia/core';
import { PluginCopies } from './PluginCopies';

export function WarningList({ warnings }: { warnings: Warning[] }) {
  if (warnings.length === 0) return null;

  return (
    <details className="warnings">
      <summary>Warnings ({warnings.length})</summary>
      <ul>
        {warnings.map((warning) => (
          <li key={`${warning.kind} ${warning.paths.join(' ')}`}>
            <span>{warning.message}</span>
            {warning.plugin ? (
              <PluginCopies {...warning.plugin} />
            ) : (
              warning.paths.map((path) => <code key={path}>{path}</code>)
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
