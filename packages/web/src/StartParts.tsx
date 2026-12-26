import type { StartPart } from '@harnessia/core';

const KINDS = [
  ['skill', 'Skills'],
  ['plugin', 'Plugins'],
  ['server', 'MCP servers'],
] as const;

interface Props {
  parts: StartPart[];
  chosen: Set<string>;
  onChange: (id: string) => void;
}

/** What can be taken, and why the rest cannot. */
export function StartParts({ parts, chosen, onChange }: Props) {
  if (parts.length === 0) return <p>It has nothing to take.</p>;
  return KINDS.map(([kind, label]) => {
    const some = parts.filter((part) => part.kind === kind);
    if (some.length === 0) return null;
    return (
      <fieldset key={kind} className="parts">
        <legend className="group">{label}</legend>
        {some.map(({ id, name, reason, note }) => (
          <label key={id} className="choice">
            <input
              type="checkbox"
              checked={chosen.has(id)}
              disabled={reason !== undefined}
              onChange={() => onChange(id)}
            />
            <span>
              {name}
              {(reason ?? note) && <span className="note">{reason ?? note}</span>}
            </span>
          </label>
        ))}
      </fieldset>
    );
  });
}
