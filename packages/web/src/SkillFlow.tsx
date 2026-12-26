import type { Scope, Skill } from '@harnessia/core';
import { type CSSProperties, useMemo } from 'react';
import { FlowNode } from './FlowNode';
import { layoutFlow } from './layoutFlow';

export interface FlowFilter {
  /** As `sourceOf` gives it. */
  source?: string;
  scope?: Scope;
}

interface Props {
  skills: Skill[];
  filter: FlowFilter;
  onFilter: (filter: FlowFilter) => void;
}

/** From the origin of the skills to where they are installed. Each part is a filter. */
export function SkillFlow({ skills, filter, onFilter }: Props) {
  const { height, top, sources, scopes, bands } = useMemo(
    () => layoutFlow(skills),
    [skills],
  );
  const { source, scope } = filter;

  return (
    <section className="panel flow" aria-label="From origin to scope">
      <fieldset style={{ '--top': `${top.sources}px` } as CSSProperties}>
        <legend>Origin</legend>
        {sources.map(({ key, ...node }) => (
          <FlowNode
            key={key}
            {...node}
            total={skills.length}
            isChosen={key === source}
            onChoose={() =>
              onFilter({ ...filter, source: key === source ? undefined : key })
            }
          />
        ))}
      </fieldset>
      {/* The names and numbers are in the buttons, and two of them choose a band. */}
      <svg
        aria-hidden="true"
        height={height}
        viewBox={`0 0 100 ${height}`}
        preserveAspectRatio="none"
      >
        {bands.map((band) => {
          const { from, to, width } = band;
          const isChosen = band.source === source && band.scope === scope;
          const isOut =
            (source && band.source !== source) || (scope && band.scope !== scope);
          return (
            // biome-ignore lint/a11y/noStaticElementInteractions: see above.
            <path
              key={band.title + band.source}
              data-kind={band.kind}
              data-dimmed={isOut || undefined}
              data-chosen={isChosen || undefined}
              d={`M0,${from}C50,${from} 50,${to} 100,${to}v${width}C50,${to + width} 50,${from + width} 0,${from + width}Z`}
              onClick={() =>
                onFilter(isChosen ? {} : { source: band.source, scope: band.scope })
              }
            >
              <title>{band.title}</title>
            </path>
          );
        })}
      </svg>
      <fieldset style={{ '--top': `${top.scopes}px` } as CSSProperties}>
        <legend>Scope</legend>
        {scopes.map(({ key, ...node }) => (
          <FlowNode
            key={key}
            {...node}
            total={skills.length}
            isChosen={key === scope}
            onChoose={() =>
              onFilter({ ...filter, scope: key === scope ? undefined : key })
            }
          />
        ))}
      </fieldset>
    </section>
  );
}
