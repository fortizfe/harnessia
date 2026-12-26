import type { Warning } from '@harnessia/core';

interface Props {
  plugin: NonNullable<Warning['plugin']>;
  onUpdate: () => void;
}

export function PluginCopies({ plugin, onUpdate }: Props) {
  const { name, copies, skills, update } = plugin;

  return (
    <>
      <ul className="copies" aria-label={`Copies of ${name}`}>
        {copies.map(({ version, project, scope }) => (
          <li key={`${version} ${project} ${scope}`}>
            <strong>{version ?? 'Unknown version'}</strong>{' '}
            {project ? `only in ${project}` : 'for all your projects'}
          </li>
        ))}
      </ul>
      <p className="note">Skills in more than one version: {skills.join(', ')}</p>
      {update && (
        <button type="button" onClick={onUpdate}>
          Update all copies <span className="visually-hidden">of {name}</span>
        </button>
      )}
    </>
  );
}
