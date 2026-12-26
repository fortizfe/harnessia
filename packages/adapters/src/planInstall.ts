import type { UpdateStep } from '@harnessia/core';
import type { Part } from './Part';

/** The commands that install some parts. Never `--force`. */
export function planInstall(
  parts: Part[],
  folder: string,
  /** Without it, APM uses the agents of the project. */
  target: string[] = [],
): UpdateStep[] {
  const install = ['apm', 'install', ...target];
  const references = parts.flatMap(({ reference }) => reference ?? []);
  const servers = parts.flatMap(({ server }) => (server ? [server] : []));
  return [
    ...(references.length > 0 ? [[...install, ...references]] : []),
    ...servers.map((server) => [...install, ...server]),
  ].map((command) => ({ command, folder }));
}
