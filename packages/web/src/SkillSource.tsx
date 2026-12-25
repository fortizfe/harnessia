import type { Origin, Skill, Version } from '@harnessia/core';

export function SkillSource({ skill }: { skill: Skill }) {
  const { origin, version, installations } = skill;
  const [label, name] = describeOrigin(origin);
  const url = origin.kind === 'unknown' ? undefined : origin.url;

  return (
    <>
      <dl className="source">
        <div>
          <dt>{label}</dt>
          <dd>{name}</dd>
        </div>
        <div>
          <dt>Version</dt>
          <dd>{version ? describeVersion(version) : 'Cannot be read'}</dd>
        </div>
      </dl>
      <details>
        <summary>
          Location<span className="visually-hidden"> of {skill.name}</span>
        </summary>
        <dl className="paths">
          <dt>Installed at</dt>
          {[...new Set(installations.map(({ path }) => path))].map((path) => (
            <dd key={path}>{path}</dd>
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
      </details>
    </>
  );
}

function describeOrigin(origin: Origin): [label: string, name: string] {
  if (origin.kind === 'repository') return ['Repository', origin.name];
  if (origin.kind === 'declared')
    return [`Declared in ${origin.file.split(/[\\/]/).at(-1)}`, origin.name];
  return ['Origin', 'Unknown origin'];
}

function describeVersion({ value, source, date, modified }: Version): string {
  if (source === 'metadata') return `${value} · from metadata`;
  if (source === 'plugin') return `${value} · from the plugin`;
  const short = value.slice(0, 7);
  if (source === 'hash') return `${short} · content hash`;
  const day = date && `, ${dayFormat.format(new Date(date))}`;
  return `${short} · last commit${day ?? ''}${modified ? ' · modified' : ''}`;
}

const dayFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' });
