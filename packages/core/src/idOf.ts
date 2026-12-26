import { createHash } from 'node:crypto';

/** Names a skill or a repository in the API, so that no request carries a path. */
export const idOf = (path: string) =>
  createHash('sha256').update(path).digest('hex').slice(0, 16);
