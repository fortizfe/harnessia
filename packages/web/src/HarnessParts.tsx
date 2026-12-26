import type { Agent, Harness } from '@harnessia/core';
import { formatSize } from './formatSize';
import { HarnessPart } from './HarnessPart';

interface Props {
  agents: Agent[];
  harness: Harness;
  /** Folder of the repository: its paths are shown from it. */
  root: string;
}

/** What shapes the agents in a repository, besides their skills. */
export function HarnessParts({ agents, harness, root }: Props) {
  const place = (path: string) =>
    /^[\\/]/.test(path.slice(root.length)) && path.startsWith(root)
      ? path.slice(root.length + 1)
      : path;
  const names = new Map(agents.map(({ id, name }) => [id, name]));

  return (
    <>
      <HarnessPart
        title="Instructions"
        empty="No instructions."
        unit="file"
        items={harness.instructions.map(({ path, size, agents }) => ({
          key: path,
          name: place(path),
          note: `${agents.map((id) => names.get(id)).join(', ')} · ${formatSize(size)}`,
        }))}
      />
      <HarnessPart
        title="MCP servers"
        empty="No servers."
        unit="server"
        items={harness.servers.map(({ name, type, file, plugin }) => ({
          key: `${file} ${name}`,
          name,
          note: `${type ?? 'connection not valid'} · ${plugin ?? place(file)}`,
        }))}
      >
        Only those of Claude Code for this project and its plugins. To see also your
        personal and local ones, run <code>claude mcp list</code>.
      </HarnessPart>
      <HarnessPart
        title="Hooks"
        empty="No hooks."
        unit="event"
        items={harness.hooks.map(({ event, count, file, plugin }) => ({
          key: `${file} ${event}`,
          name: event,
          note: `${count} ${count === 1 ? 'hook' : 'hooks'} · ${plugin ?? place(file)}`,
        }))}
      >
        Commands that Claude Code may run on its own.
      </HarnessPart>
    </>
  );
}
