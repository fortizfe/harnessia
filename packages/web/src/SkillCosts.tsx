import type { Agent, LoadedSkill, Skill } from '@harnessia/core';
import { measureCosts } from '@harnessia/core/measureCosts';
import { sum } from '@harnessia/core/sum';
import { Fragment } from 'react';
import { sessionKey } from './api';
import { CostChart } from './CostChart';
import { CostTable } from './CostTable';

interface Props {
  agents: Agent[];
  loaded: LoadedSkill[];
  /** By id. */
  skills: Map<string, Skill>;
  now: string;
}

/** What the skills of a repository take in every session, and whether they are worth it. */
export function SkillCosts({ agents, loaded, skills, now }: Props) {
  const costs = measureCosts(agents, loaded, skills);
  if (costs.length === 0) return null;
  const hasUsage = agents.some((agent) => agent.hasUsage);
  const total = sum(costs.map(({ tokens }) => tokens));

  return (
    <section aria-labelledby="costs">
      <h4 id="costs">What skills cost</h4>
      <p className="heaviest">
        About {total.toLocaleString('en')} tokens in every session of Claude Code. The
        heaviest:{' '}
        {costs.slice(0, 3).map(({ id, name, tokens }, i) => (
          <Fragment key={id}>
            {i > 0 && ', '}
            <a href={`#${sessionKey()}/${id}`}>{name}</a> ({tokens.toLocaleString('en')})
          </Fragment>
        ))}
        .
      </p>
      <p className="count">
        Tokens are an estimate.{' '}
        {hasUsage
          ? 'Uses are those of Claude Code in all your projects.'
          : 'There is no usage data of Claude Code.'}
      </p>
      {hasUsage && <CostChart costs={costs} />}
      <details>
        <summary>Cost of each skill</summary>
        <CostTable costs={costs} hasUsage={hasUsage} now={now} />
      </details>
    </section>
  );
}
