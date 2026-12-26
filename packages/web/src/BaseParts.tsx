import type { StartPart } from '@harnessia/core';
import { PART_KINDS } from './partKinds';

/** What the base of the team offers. */
export function BaseParts({ parts }: { parts: StartPart[] }) {
  if (parts.length === 0) return <p>It offers nothing yet.</p>;
  return PART_KINDS.map(([kind, label]) => {
    const some = parts.filter((part) => part.kind === kind);
    if (some.length === 0) return null;
    return (
      <section key={kind} aria-labelledby={`base-${kind}`}>
        <h4 id={`base-${kind}`}>
          {label} ({some.length})
        </h4>
        <ul className="skills">
          {some.map(({ id, name, reason, note }) => (
            <li key={id}>
              <span>
                {name}
                {(reason ?? note) && <span className="note">{reason ?? note}</span>}
              </span>
            </li>
          ))}
        </ul>
      </section>
    );
  });
}
