import { useLayoutEffect, useRef } from 'react';
import { RepositoryList } from './RepositoryList';
import { Skeleton } from './Skeleton';
import { SkillDetail } from './SkillDetail';
import { SkillList } from './SkillList';
import { useScan } from './useScan';
import { useView } from './useView';
import { ViewNav } from './ViewNav';

export function App() {
  const { report, loading, error, refresh, changeFolder } = useScan();
  const positions = useRef(new Map<string, number>());
  const view = useView((from) => positions.current.set(from, window.scrollY));
  const id = view === 'repositories' ? '' : view;
  /** The list on screen, or the one the open skill was chosen from. */
  const list = useRef('');
  if (!id) list.current = view;
  const shown = useRef(view);
  /** The open skill and the list it was opened from. */
  const opened = useRef({ id, from: '' });

  // Back on a list: where it was, on the skill that was open.
  useLayoutEffect(() => {
    const left = shown.current;
    if (view === left) return;
    shown.current = view;
    if (id) {
      opened.current = { id, from: left };
      return;
    }
    window.scrollTo(0, positions.current.get(view) ?? 0);
    const { id: skill, from } = opened.current;
    opened.current = { id: '', from: '' };
    // Going to another view keeps the focus on what was used to get there.
    if (!skill || from !== view) return;
    const prefix = view ? 'repo-skill' : 'skill';
    const link = document.getElementById(`${prefix}-${skill}`);
    (link ?? document.getElementById('search'))?.focus({ preventScroll: true });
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
        {!report && loading && <Skeleton />}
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
            <div hidden={view !== ''}>
              <SkillList report={report} onFolderChange={changeFolder} />
            </div>
            <div hidden={view !== 'repositories'}>
              <RepositoryList report={report} />
            </div>
          </>
        )}
      </main>
    </>
  );
}
