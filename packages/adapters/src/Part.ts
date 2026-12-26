import type { Published, StartPart } from '@harnessia/core';
import type { Fields } from './readJson';

/** With what only the server needs: see `toStartPart`. */
export interface Part extends StartPart {
  /** What APM needs to install it. */
  reference?: string;
  server?: string[];
  /** Where a part of a base comes from. */
  place?: Published;
  /** It is in the base itself. */
  isOwn?: boolean;
  /** An MCP server as its base declares it. Never leaves the server. */
  declared?: Fields;
}

/** What the browser may see. */
export const toStartPart = ({ id, kind, name, reason, note }: Part): StartPart => ({
  id,
  kind,
  name,
  ...(reason && { reason }),
  ...(note && { note }),
});
