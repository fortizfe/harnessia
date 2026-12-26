import { repositoryName } from '@harnessia/core';

/** Names a folder of a repository, whatever way its address is written. */
export function packageKey(url: string, path = ''): string {
  const host = url.includes('://')
    ? URL.parse(url)?.hostname
    : /^(?:[^@/]+@)?([^/:]+):/.exec(url)?.[1];
  return [host, repositoryName(url), path].filter(Boolean).join('/').toLowerCase();
}
