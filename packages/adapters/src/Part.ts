import type { StartPart } from '@harnessia/core';

/** With what APM needs to install it, which does not leave the server. */
export interface Part extends StartPart {
  reference?: string;
  server?: string[];
}
