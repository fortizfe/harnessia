import type { ScanReport, Skill } from '@harnessia/core';
import { useRef, useState } from 'react';
import { sessionKey } from './api';
import { describeSkills } from './describeSkills';
import { hasScope, sourceOf } from './layoutFlow';
import { moveItems } from './moveItems';
import { SkillCard } from './SkillCard';
import { type FlowFilter, SkillFlow } from './SkillFlow';

export function SkillList({ report }: { report: ScanReport }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FlowFilter>({});
  const [agent, setAgent] = useState('');
  const list = useRef<HTMLUListElement>(null);
  const search = useRef<HTMLInputElement>(null);

  const { source, scope } = filter;
  const isFor = (skill: Skill, id: string) =>
    skill.installations.some((installation) => installation.agent === id);
  const agents = report.agents.filter(({ id }) =>
    report.skills.some((skill) => isFor(skill, id)),
  );
  // A refresh may leave an agent without skills.
  const chosenAgent = agents.find(({ id }) => id === agent)?.id;
  const wanted = query.trim().toLowerCase();
  const skills = report.skills.filter(
    (skill) =>
      `${skill.name}\n${skill.summary}`.toLowerCase().includes(wanted) &&
      (!scope || hasScope(skill, scope)) &&
      (!source || sourceOf(skill.origin) === source) &&
      (!chosenAgent || isFor(skill, chosenAgent)),
  );

  const clear = () => {
    setQuery('');
    setFilter({});
    setAgent('');
    search.current?.focus();
  };

  const total = report.skills.length;
  const tracked = report.skills.filter(({ origin }) => origin.kind === 'repository');
  // Without git, no origin is known.
  const gitMissing = report.warnings.some(({ kind }) => kind === 'git-missing');
  const known = gitMissing ? describeSkills(total) : describeAll(tracked.length, total);
  const title = total === 0 ? 'No skills found' : known;
  const chosen = tracked.find(({ origin }) => sourceOf(origin) === source)?.origin;
  const repository = report.repositories.find(
    ({ path }) => chosen?.kind === 'repository' && path === chosen.path,
  );

  return (
    <>
      <h2>{title}</h2>
      {total > 0 && (
        <SkillFlow
          skills={report.skills}
          filter={filter}
          onFilter={(next) => moveItems(list.current, () => setFilter(next))}
        />
      )}
      <label className="visually-hidden" htmlFor="search">
        Search skills
      </label>
      <input
        id="search"
        ref={search}
        type="search"
        placeholder="Search skills…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {agents.length > 1 && (
        <label className="agent">
          Agent
          <select
            value={chosenAgent ?? ''}
            onChange={({ target }) => {
              moveItems(list.current, () => setAgent(target.value));
            }}
          >
            <option value="">Any</option>
            {agents.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="filters">
        <p className="count" role="status" aria-label="Results">
          {describeSkills(skills.length)}
        </p>
        {repository && (
          <a href={`#${sessionKey()}/repo/${repository.id}`}>Open repository</a>
        )}
        {(query || scope || source || chosenAgent) && (
          <button type="button" onClick={clear}>
            Clear filters
          </button>
        )}
      </div>
      {total === 0 && <p>You can add your project folders in “Search folders”.</p>}
      {total > 0 && skills.length === 0 && (
        <p>Nothing matches your search and filters.</p>
      )}
      <ul ref={list} className="grid" aria-label="Skills">
        {skills.map((skill) => (
          <SkillCard key={skill.realPath} skill={skill} />
        ))}
      </ul>
    </>
  );
}

const describeAll = (tracked: number, total: number) =>
  `${tracked} of ${describeSkills(total)} ${tracked === 1 ? 'comes' : 'come'} from your repositories`;
