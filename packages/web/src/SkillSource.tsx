import type { Origin, Skill, Version } from '@harnessia/core';

export function SkillSource({ skill }: { skill: Skill }) {
  const { origin, version } = skill;
  const [label, name] = describeOrigin(origin);

  return (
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
