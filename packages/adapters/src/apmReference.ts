import { type Published, repositoryName } from '@harnessia/core';

/** How APM names a folder of a repository, or undefined if it cannot. */
export function apmReference({ url, path, commit }: Published): string | undefined {
  const host = url.includes('://')
    ? URL.parse(url)?.hostname
    : /^(?:[\w.-]+@)?([^/\\:]{2,}):/.exec(url)?.[1];
  const name = repositoryName(url);
  // It ends up in a command. More levels, as in GitLab, could be taken for a folder.
  if (!host || !/^\w[\w.-]*\.[a-z]+$/i.test(host)) return undefined;
  if (!name || !/^\w[\w.-]*\/[\w.-]+$/.test(name)) return undefined;
  if (path && !path.split('/').every((part) => /^[\w.@+-]+$/.test(part) && part !== '..'))
    return undefined;
  const place = [host === 'github.com' ? '' : host, name, path].filter(Boolean).join('/');
  return commit ? `${place}#${commit}` : place;
}
