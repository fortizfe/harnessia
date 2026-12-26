import type { Skill } from '@harnessia/core';
import { describeScope } from './describeScope';

export function SkillPaths({ skill }: { skill: Skill }) {
  const url = skill.origin.kind === 'unknown' ? undefined : skill.origin.url;
  // The same link may count for two scopes; the same pair says nothing new.
  const installed = new Map(
    skill.installations.map((i) => [`${i.path}\n${describeScope(i)}`, i]),
  );

  return (
    <dl className="paths">
      <dt>Installed at</dt>
      {installed.size === 0 && <dd>Not installed</dd>}
      {[...installed].map(([key, installation]) => (
        <dd key={key}>
          {installation.path} <span className="badge">{describeScope(installation)}</span>
        </dd>
      ))}
      <dt>Real path</dt>
      <dd>{skill.realPath}</dd>
      {url && (
        <>
          <dt>Remote</dt>
          <dd>{url}</dd>
        </>
      )}
    </dl>
  );
}
