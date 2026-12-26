import type { Warning } from '@harnessia/core';

export function PluginCopies({ name, copies, skills }: NonNullable<Warning['plugin']>) {
  return (
    <>
      <ul className="copies" aria-label={`Copies of ${name}`}>
        {copies.map(({ version, project }) => (
          <li key={`${version} ${project}`}>
            <strong>{version ?? 'Unknown version'}</strong>{' '}
            {project ? `only in ${project}` : 'for all your projects'}
          </li>
        ))}
      </ul>
      <p className="note">Skills in more than one version: {skills.join(', ')}</p>
    </>
  );
}
