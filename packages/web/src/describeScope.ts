import type { Installation } from '@harnessia/core';

export function describeScope({ scope, plugin, project }: Installation): string {
  const place =
    project?.split(/[\\/]/).at(-1) ?? (scope === 'plugin' ? 'user' : undefined);
  return [scope, plugin?.name, place].filter(Boolean).join(' · ');
}
