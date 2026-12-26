import type { Origin, ScanReport, Scope } from '@harnessia/core';
import { useRef, useState } from 'react';
import { FilterSelect } from './FilterSelect';
import { FolderEditor } from './FolderEditor';
import { SkillCard } from './SkillCard';
import type { useScan } from './useScan';
import { WarningList } from './WarningList';

const SCOPES: Record<Scope, string> = {
  personal: 'Personal',
  project: 'Project',
  plugin: 'Plugin',
  synced: 'Synced',
};
const ORIGINS: Record<Origin['kind'], string> = {
  repository: 'Repository',
  declared: 'Declared',
  unknown: 'Unknown',
};

interface Props {
  report: ScanReport;
  onFolderChange: ReturnType<typeof useScan>['changeFolder'];
}

export function SkillList({ report, onFolderChange }: Props) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('');
  const [origin, setOrigin] = useState('');
  const search = useRef<HTMLInputElement>(null);

  const wanted = query.trim().toLowerCase();
  const skills = report.skills.filter(
    (skill) =>
      `${skill.name}\n${skill.summary}`.toLowerCase().includes(wanted) &&
      (!scope || skill.installations.some((i) => i.scope === scope)) &&
      (!origin || skill.origin.kind === origin),
  );

  const clear = () => {
    setQuery('');
    setScope('');
    setOrigin('');
    search.current?.focus();
  };

  return (
    <>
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
      <div className="filters">
        <FilterSelect label="Scope" options={SCOPES} value={scope} onChange={setScope} />
        <FilterSelect
          label="Origin"
          options={ORIGINS}
          value={origin}
          onChange={setOrigin}
        />
        {(query || scope || origin) && (
          <button type="button" onClick={clear}>
            Clear filters
          </button>
        )}
      </div>
      <FolderEditor folders={report.folders} onChange={onFolderChange} />
      <WarningList warnings={report.warnings} />
      <p className="count" role="status" aria-label="Results">
        {skills.length === 1 ? '1 skill' : `${skills.length} skills`}
      </p>
      {report.skills.length === 0 && (
        <p>No skills found. You can add your project folders in “Search folders”.</p>
      )}
      {report.skills.length > 0 && skills.length === 0 && (
        <p>Nothing matches your search and filters.</p>
      )}
      <ul className="grid" aria-label="Skills">
        {skills.map((skill) => (
          <SkillCard key={skill.realPath} skill={skill} />
        ))}
      </ul>
    </>
  );
}
