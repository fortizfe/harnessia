import { join } from 'node:path';
import { exists } from './exists';
import { packageKey } from './packageKey';
import { asFields, asText, type Fields } from './readJson';
import { readYaml } from './readYaml';

/** The last format that was looked at. */
const VERSION = 4;

export interface Locked {
  key: string;
  type?: string;
  commit?: string;
  /** The version that was asked for. */
  ref?: string;
  /** It is there because another package needs it. */
  isIndirect: boolean;
  /** Hashes of its files, by path. */
  files: [path: string, hash: string][];
  /** A plugin has only one hash for its folder. */
  plugin?: { path: string; hash: string };
}

export interface Lock {
  packages: Locked[];
  /** MCP servers as they were installed, by name. */
  servers: Map<string, Fields>;
  /** Those that Claude Code has to have. */
  claudeServers: string[];
}

/** What APM wrote down about what it installed in a repository. Untrusted. */
export async function readLock(root: string): Promise<Lock | { problem: string }> {
  const file = join(root, 'apm.lock.yaml');
  const fields = await readYaml(file);
  if (!fields)
    return {
      problem: (await exists(file))
        ? 'Its apm.lock.yaml is not valid.'
        : 'It has no apm.lock.yaml.',
    };
  if (Number(fields.lockfile_version) > VERSION)
    return { problem: 'Its apm.lock.yaml is from an APM that is too new for Harnessia.' };

  const configs = asFields(fields.mcp_configs);
  return {
    packages: asList(fields.dependencies)
      .map(asFields)
      .flatMap((one) => {
        const repository = asText(one.repo_url);
        if (!repository) return [];
        const url = `https://${asText(one.host) ?? 'github.com'}/${repository}`;
        const native = asFields(one.native_plugin);
        const [path, hash] = [asText(native.root), asText(native.fingerprint)];
        const hashes = Object.entries(asFields(one.deployed_file_hashes));
        return {
          key: packageKey(url, asText(one.virtual_path)),
          type: asText(one.package_type),
          commit: asText(one.resolved_commit),
          ref: asText(one.resolved_ref),
          isIndirect: one.resolved_by !== undefined,
          files: hashes.map(([path, hash]): [string, string] => [path, String(hash)]),
          ...(path && hash && { plugin: { path, hash } }),
        };
      }),
    servers: new Map(
      asList(fields.mcp_servers).map((name) => [
        String(name),
        asFields(configs[String(name)]),
      ]),
    ),
    claudeServers: asList(asFields(fields.mcp_target_servers).claude).map(String),
  };
}

const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
