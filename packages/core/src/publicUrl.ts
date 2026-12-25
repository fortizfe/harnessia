/** A remote address that is safe to show, or undefined when we cannot be sure it is. */
export function publicUrl(raw: string): string | undefined {
  const url = raw.trim();
  if (url.includes('://')) {
    try {
      const parsed = new URL(url);
      parsed.username = '';
      parsed.password = '';
      parsed.search = '';
      parsed.hash = '';
      return parsed.href;
    } catch {
      return undefined;
    }
  }
  // `ext::command` runs a program. Before an @, anything but a plain user could be a secret.
  if (url.includes('::') || !/^([\w.-]*@)?[^@]*$/.test(url)) return undefined;
  return url || undefined;
}

/** `owner/repo` for a remote on a server; undefined for a path on this machine. */
export function repositoryName(url: string): string | undefined {
  // Two characters before the colon, so that `C:/folder` is not taken for a host.
  const path = url.includes('://')
    ? /^(?!file:)[^:]+:\/\/[^/]+\/(.*)$/.exec(url)?.[1]
    : /^[^/\\]{2,}:([^\\].*)$/.exec(url)?.[1];
  const name = path?.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '');
  return name || undefined;
}
