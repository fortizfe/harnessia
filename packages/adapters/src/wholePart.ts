import type { Published, Repository } from '@harnessia/core';
import type { Part } from './Part';
import { refer } from './refer';

/** A base as only one package, for the projects that have it so. */
export const wholePart = (
  { name }: Repository,
  published: Published | { reason: string },
): Part => ({
  id: 'base',
  kind: 'package',
  name,
  note: 'It has the whole base installed, so everything changes at once.',
  ...refer(published, ''),
});
