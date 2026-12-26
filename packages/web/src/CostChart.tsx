import type { SkillCost } from '@harnessia/core/measureCosts';
import { useCallback, useRef, useState } from 'react';
import { sessionKey } from './api';
import { describeUses } from './describeUses';
import { NEVER, placeCosts, SPOT } from './placeCosts';
import { Tooltip } from './Tooltip';
import { useWidth } from './useWidth';

const HEIGHT = 200;

/** What each skill takes against how much it is used. The table has the same links. */
export function CostChart({ costs }: { costs: SkillCost[] }) {
  const plot = useRef<HTMLDivElement>(null);
  const width = useWidth(plot);
  const [pointed, setPointed] = useState<string>();
  const close = useCallback(() => setPointed(undefined), []);

  const places = placeCosts(
    costs.map(({ tokens, usage }) => ({ tokens, count: usage?.count })),
    { width, height: HEIGHT },
  );
  const dots = costs.flatMap((cost, i) => {
    const place = places[i];
    return place ? [{ ...cost, ...place }] : [];
  });
  const about = dots.find(({ id }) => id === pointed);
  const most = Math.max(0, ...costs.map(({ usage }) => usage?.count ?? 0));

  return (
    <div className="costs" aria-hidden="true">
      <p className="count">↑ Tokens, up to {costs[0]?.tokens.toLocaleString('en')}</p>
      <div ref={plot} className="plot" style={{ height: HEIGHT }}>
        <span className="never" style={{ width: `${NEVER * 100}%` }} />
        {width > 0 &&
          dots.map(({ id, x, y, isCostly }) => (
            <a
              key={id}
              className="cost"
              href={`#${sessionKey()}/${id}`}
              tabIndex={-1}
              style={{ transform: `translate(${x - SPOT / 2}px, ${SPOT / 2 - y}px)` }}
              onPointerEnter={() => setPointed(id)}
              onPointerLeave={close}
            >
              <span className="mark" data-costly={isCostly || undefined} />
            </a>
          ))}
        {about && (
          <Tooltip x={`${about.x}px`} y={`${about.y + SPOT}px`} onClose={close}>
            <strong>{about.name}</strong>
            {about.tokens.toLocaleString('en')} tokens · {describeUses(about.usage)}
          </Tooltip>
        )}
      </div>
      <div className="axis">
        <span style={{ width: `${NEVER * 100}%` }}>Never used</span>
        <span>1 use</span>
        <span>{most > 1 && `${most.toLocaleString('en')} uses`}</span>
      </div>
      {costs.some(({ isCostly }) => isCostly) && (
        <ul className="legend">
          <li>
            <span className="mark" />
            Skill
          </li>
          <li>
            <span className="mark" data-costly />
            Costly and never used
          </li>
        </ul>
      )}
    </div>
  );
}
