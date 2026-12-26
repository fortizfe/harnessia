import type { SkillCost } from '@harnessia/core/measureCosts';
import { useState } from 'react';
import { sessionKey } from './api';
import { formatAge } from './formatAge';

interface Column {
  title: string;
  /** Greater goes first the first time it is chosen. */
  value: (cost: SkillCost) => number;
}

const TOKENS: Column = { title: 'Tokens', value: ({ tokens }) => tokens };
const USED: Column[] = [
  { title: 'Uses', value: ({ usage }) => usage?.count ?? 0 },
  { title: 'Last used', value: ({ usage }) => (usage ? Date.parse(usage.lastUsed) : 0) },
];

interface Props {
  /** The heaviest first. */
  costs: SkillCost[];
  hasUsage: boolean;
  now: string;
}

export function CostTable({ costs, hasUsage, now }: Props) {
  const [{ by, isUp }, setOrder] = useState({ by: TOKENS.title, isUp: false });
  const columns = hasUsage ? [TOKENS, ...USED] : [TOKENS];
  const { value } = columns.find(({ title }) => title === by) ?? TOKENS;
  const sorted = costs.toSorted((a, b) => (value(b) - value(a)) * (isUp ? -1 : 1));

  return (
    <div className="loaded">
      <table aria-label="Cost and use of each skill">
        <thead>
          <tr>
            <th scope="col">Skill</th>
            {columns.map(({ title }) => (
              <th
                key={title}
                scope="col"
                aria-sort={title === by ? (isUp ? 'ascending' : 'descending') : undefined}
              >
                <button
                  type="button"
                  onClick={() => setOrder({ by: title, isUp: title === by && !isUp })}
                >
                  {title}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map(({ id, name, tokens, usage, isCostly }) => (
            <tr key={id}>
              <th scope="row">
                <a href={`#${sessionKey()}/${id}`}>{name}</a>
                {isCostly && <span className="note">Costly and never used</span>}
              </th>
              <td>{tokens.toLocaleString('en')}</td>
              {hasUsage && (
                <>
                  <td>{usage?.count.toLocaleString('en') ?? 'No recorded uses'}</td>
                  <td>{usage ? formatAge(usage.lastUsed, now) : '–'}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
