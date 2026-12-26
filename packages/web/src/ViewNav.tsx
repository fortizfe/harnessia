import { sessionKey } from './api';

export function ViewNav({ view }: { view: string }) {
  const isHome = view === '' || view.startsWith('repo/');
  return (
    <nav aria-label="Views">
      <a href={`#${sessionKey()}`} aria-current={isHome ? 'page' : undefined}>
        Repositories
      </a>
      <a
        href={`#${sessionKey()}/skills`}
        aria-current={view === 'skills' ? 'page' : undefined}
      >
        Skills
      </a>
      <a
        href={`#${sessionKey()}/team`}
        aria-current={view === 'team' ? 'page' : undefined}
      >
        Team
      </a>
    </nav>
  );
}
