import type { Skill } from '@harnessia/core';
import { SkillSource } from './SkillSource';

export function SkillCard({ skill }: { skill: Skill }) {
  const scopes = [...new Set(skill.installations.map((i) => i.scope))];
  const count = skill.installations.length;

  return (
    <li className="card">
      <h2>{skill.name}</h2>
      <p className="summary">{skill.summary || 'No description'}</p>
      <p className="meta">
        {scopes.map((scope) => (
          <span className="badge" key={scope}>
            {scope}
          </span>
        ))}
        <span>{count === 1 ? '1 installation' : `${count} installations`}</span>
      </p>
      <SkillSource skill={skill} />
    </li>
  );
}
