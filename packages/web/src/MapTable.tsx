import type { ReactNode } from 'react';
import { describePart } from './describePart';
import { isUpToDate } from './followsBase';
import type { TeamReport } from './toReport';

type Row = TeamReport['repositories'][number];

interface Props {
  rows: Row[];
  /** What goes in the first column of each one. Only its name, if it is not given. */
  children?: (row: Row) => ReactNode;
}

/** Each repository against each part of the base. Its name is in the element `map`. */
export function MapTable({ rows, children }: Props) {
  // All of those that can be compared are so with the same parts.
  const columns = rows.find(({ parts }) => parts.length > 0)?.parts ?? [];
  return (
    <table className="team-map" aria-labelledby="map">
      <thead>
        <tr>
          <th scope="col">Repository</th>
          {columns.map(({ kind, name }, i) => (
            <th key={keyOf(kind, name, i)} scope="col">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={keyOf('row', row.name, i)}>
            <th scope="row">
              {children ? children(row) : row.name}
              {row.extras > 0 && (
                <span className="note">{row.extras} more, not of the base</span>
              )}
            </th>
            {row.problem && (
              <td colSpan={Math.max(columns.length, 1)}>
                Not comparable
                <span className="note">{row.problem}</span>
              </td>
            )}
            {row.parts.map((part, j) => (
              <td
                key={keyOf(part.kind, part.name, j)}
                className={isUpToDate(part) ? 'same' : 'differs'}
              >
                {/* On a narrow screen there are no columns. */}
                <span className="column" aria-hidden="true">
                  {part.name}
                </span>
                {describePart(part).map(({ label, detail }) => (
                  <span key={label} className="state">
                    {label}
                    {detail && <span className="note">{detail}</span>}
                  </span>
                ))}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Two may have the same name. */
const keyOf = (kind: string, name: string, i: number) => `${kind} ${name} ${i}`;
