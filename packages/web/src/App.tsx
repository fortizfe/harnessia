import { useRef, useState } from 'react';
import { Skeleton } from './Skeleton';
import { SkillCard } from './SkillCard';
import { useScan } from './useScan';
import { WarningList } from './WarningList';

export function App() {
  const { report, loading, error, refresh } = useScan();
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);

  const wanted = query.trim().toLowerCase();
  const skills = (report?.skills ?? []).filter((skill) =>
    `${skill.name}\n${skill.summary}`.toLowerCase().includes(wanted),
  );

  const clear = () => {
    setQuery('');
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
        {report && (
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
            <WarningList warnings={report.warnings} />
            <p className="count" role="status">
              {skills.length === 1 ? '1 skill' : `${skills.length} skills`}
            </p>
            {report.skills.length === 0 && (
              <p>No skills found in your personal skills folder.</p>
            )}
            {report.skills.length > 0 && skills.length === 0 && (
              <p>
                Nothing matches your search.{' '}
                <button type="button" onClick={clear}>
                  Clear search
                </button>
              </p>
            )}
            <ul className="grid" aria-label="Skills">
              {skills.map((skill) => (
                <SkillCard key={skill.realPath} skill={skill} />
              ))}
            </ul>
          </>
        )}
      </main>
    </>
  );
}
