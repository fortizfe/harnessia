import { useLayoutEffect, useRef } from 'react';
import { FolderEditor } from './FolderEditor';
import { HomeSkeleton } from './HomeSkeleton';
import { RepositoryList } from './RepositoryList';
import { Skeleton } from './Skeleton';
import { SkillDetail } from './SkillDetail';
import { SkillList } from './SkillList';
import { TeamView } from './TeamView';
import { useChecks } from './useChecks';
import { useScan } from './useScan';
import { useView } from './useView';
import { ViewNav } from './ViewNav';
import { WarningList } from './WarningList';

/** Opening or closing a repository does not leave the list: both share a position. */
const placeOf = (view: string) => (view.startsWith('repo/') ? '' : view);

export function App() {
  const { report, loading, error, refresh, rescan, changeFolder } = useScan();
  const checks = useChecks();
  const positions = useRef(new Map<string, number>());
  const view = useView((from) => positions.current.set(placeOf(from), window.scrollY));
  const place = placeOf(view);
  const id = place === 'skills' || place === 'team' ? '' : place;
  /** The view on screen, or the one the open skill was chosen from. */
  const list = useRef('');
  if (!id) list.current = view;
  const shown = useRef(view);
  /** The open skill and the view it was opened from, unless it was opened directly. */
  const opened = useRef<{ id: string; from?: string }>({ id });

  // Back on a list: where it was, on the skill that was open.
  useLayoutEffect(() => {
    const left = shown.current;
    if (view === left) return;
    shown.current = view;
    if (id) {
      opened.current = { id, from: left };
      return;
    }
    if (placeOf(left) === placeOf(view)) return;
    window.scrollTo(0, positions.current.get(placeOf(view)) ?? 0);
    const { id: skill, from } = opened.current;
    opened.current = { id: '' };
    // Going to another view keeps the focus on what was used to get there.
    if (!skill || (from !== undefined && from !== view)) return;
    if (view === 'skills') {
      const link = document.getElementById(`skill-${skill}`);
      (link ?? document.getElementById('search'))?.focus({ preventScroll: true });
      return;
    }
    // It may be further down, in a repository that scrolls on its own.
    const link = document.getElementById(`repo-skill-${skill}`);
    (link ?? document.getElementById('repository-name'))?.focus();
  }, [view, id]);

  return (
    <>
      <header>
        <h1>Harnessia</h1>
        <ViewNav view={view} />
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
        {!report && loading && (place === '' ? <HomeSkeleton /> : <Skeleton />)}
        {report && id && (
          <SkillDetail
            key={id}
            id={id}
            skill={[...report.skills, ...report.availableSkills].find((s) => s.id === id)}
            back={list.current}
            scannedAt={report.scannedAt}
          />
        )}
        {report && (
          // Hidden, not removed: they keep what was typed, chosen and unfolded.
          <>
            <div className="notes" hidden={Boolean(id)}>
              <FolderEditor folders={report.folders} onChange={changeFolder} />
              <WarningList warnings={report.warnings} onRescan={rescan} />
            </div>
            <div hidden={place !== ''}>
              <RepositoryList
                report={report}
                checks={checks}
                onRescan={rescan}
                open={/^repo\/(.+)/.exec(list.current)?.[1]}
              />
            </div>
            <div hidden={view !== 'skills'}>
              <SkillList report={report} />
            </div>
            <div hidden={view !== 'team'}>
              <TeamView report={report} checks={checks} onRescan={rescan} />
            </div>
          </>
        )}
      </main>
    </>
  );
}
