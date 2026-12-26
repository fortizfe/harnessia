import type { Skill } from '@harnessia/core';
import { sessionKey } from './api';
import { describeScope } from './describeScope';
import { SkillPaths } from './SkillPaths';
import { SkillSource } from './SkillSource';

export function SkillCard({ skill }: { skill: Skill }) {
  const scopes = [...new Set(skill.installations.map(describeScope))];
  // Several agents may read the same folder.
  const count = new Set(skill.installations.map(({ path }) => path)).size;

  return (
    <li className="card">
      <h3>
        <a id={`skill-${skill.id}`} href={`#${sessionKey()}/${skill.id}`}>
          {skill.name}
        </a>
      </h3>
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
      <details>
        <summary>
          Location<span className="visually-hidden"> of {skill.name}</span>
        </summary>
        <SkillPaths skill={skill} />
      </details>
    </li>
  );
}
