import { createHash } from 'node:crypto';

/** Names something in the API, so that no request carries a path nor a command. */
export const idOf = (text: string) =>
  createHash('sha256').update(text).digest('hex').slice(0, 16);
