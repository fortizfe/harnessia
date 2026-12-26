import type { Origin, Scope } from '@harnessia/core';
import { useLayoutEffect, useRef, useState } from 'react';
import { FilterSelect } from './FilterSelect';
import { FolderEditor } from './FolderEditor';
import { Skeleton } from './Skeleton';
import { SkillCard } from './SkillCard';
import { SkillDetail } from './SkillDetail';
import { useScan } from './useScan';
import { useSkillId } from './useSkillId';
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

export function App() {
  const { report, loading, error, refresh, changeFolder } = useScan();
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('');
  const [origin, setOrigin] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const position = useRef(0);
  const opened = useRef('');
  const id = useSkillId(() => {
    position.current = window.scrollY;
  });

  // Back on the list: where it was, on the skill that was open.
  useLayoutEffect(() => {
    if (id) {
      opened.current = id;
    } else if (opened.current) {
      window.scrollTo(0, position.current);
      const link = document.getElementById(`skill-${opened.current}`);
      (link ?? search.current)?.focus({ preventScroll: true });
      opened.current = '';
    }
  }, [id]);

  const wanted = query.trim().toLowerCase();
  const skills = (report?.skills ?? []).filter(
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
      <header>
        <h1>Harnessia</h1>
        {report && (
          <p>
            Last scan{' '}
            <time dateTime={report.scannedAt}>
              {new Date(report.scannedAt).toLocaleTimeString('en-GB')}
            </time>
          </p>
        )}
        {/* aria-disabled, not disabled: a disabled button would lose the focus. */}
        <button type="button" aria-disabled={loading} onClick={refresh}>
          Refresh
        </button>
      </header>
      <main>
        {error && (
          <div className="error" role="alert">
            <p>{error}</p>
            <button type="button" onClick={refresh}>
              Retry
            </button>
          </div>
        )}
        {!report && loading && <Skeleton />}
        {report && id && (
          <SkillDetail
            key={id}
            id={id}
            skill={report.skills.find((skill) => skill.id === id)}
            scannedAt={report.scannedAt}
          />
        )}
        {report && (
          // Hidden, not removed: it keeps what was typed, chosen and unfolded.
          <div hidden={Boolean(id)}>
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
              <FilterSelect
                label="Scope"
                options={SCOPES}
                value={scope}
                onChange={setScope}
              />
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
            <FolderEditor folders={report.folders} onChange={changeFolder} />
            <WarningList warnings={report.warnings} />
            <p className="count" role="status" aria-label="Results">
              {skills.length === 1 ? '1 skill' : `${skills.length} skills`}
            </p>
            {report.skills.length === 0 && (
              <p>
                No skills found. You can add your project folders in “Search folders”.
              </p>
            )}
            {report.skills.length > 0 && skills.length === 0 && (
              <p>Nothing matches your search and filters.</p>
            )}
            <ul className="grid" aria-label="Skills">
              {skills.map((skill) => (
                <SkillCard key={skill.realPath} skill={skill} />
              ))}
            </ul>
          </div>
        )}
      </main>
    </>
  );
}
