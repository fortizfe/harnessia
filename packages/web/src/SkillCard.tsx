import type { Installation, Skill } from '@harnessia/core';
import { SkillSource } from './SkillSource';

export function SkillCard({ skill }: { skill: Skill }) {
  const scopes = [...new Set(skill.installations.map(describeScope))];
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

function describeScope({ scope, plugin, project }: Installation): string {
  const place =
    project?.split(/[\\/]/).at(-1) ?? (scope === 'plugin' ? 'user' : undefined);
  return [scope, plugin?.name, place].filter(Boolean).join(' · ');
}
