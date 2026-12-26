import { sessionKey } from './api';

export function ViewNav({ view }: { view: string }) {
  return (
    <nav aria-label="Views">
      <a href={`#${sessionKey()}`} aria-current={view === '' ? 'page' : undefined}>
        Skills
      </a>
      <a
        href={`#${sessionKey()}/repositories`}
        aria-current={view === 'repositories' ? 'page' : undefined}
      >
        Repositories
      </a>
    </nav>
  );
}
