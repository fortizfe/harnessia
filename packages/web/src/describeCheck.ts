import type { RemoteCheck } from '@harnessia/core';

const LABELS: Record<RemoteCheck['status'], string> = {
  'up-to-date': 'Up to date',
  updates: 'Updates available',
  unreachable: 'Not reachable',
  'not-comparable': 'Cannot be compared',
};

export const describeCheck = (status: RemoteCheck['status']) => LABELS[status];
