import { type McpServer, parseSkill, type Tree, tokensIn } from '@harnessia/core';
import { inBatches } from './inBatches';
import { isState } from './isState';
import { listServers } from './listServers';
import { asFields, type Fields } from './readJson';

export const SETTINGS = '.claude/settings.json';
export const SERVERS = '.mcp.json';

const SKILL =
  /^((?:.+\/)?\.(?:agents|claude|codex|cursor|gemini|github)\/skills\/[^/]+)\//;
/** Of the root, as agents read them at the start of a session. */
const INSTRUCTION =
  /^(CLAUDE(\.local)?\.md|AGENTS(\.override)?\.md|GEMINI\.md|\.claude\/(CLAUDE|AGENTS)\.md|\.claude\/rules\/.+\.md|\.cursor\/rules\/.+\.mdc|\.github\/copilot-instructions\.md|\.github\/instructions\/.+\.instructions\.md)$/;

/** What a repository has for agents in a commit, whatever the user has set up. */
export interface CommitHarness {
  commit: string;
  /** By folder. `content` changes with any of its files. */
  skills: Map<string, { name: string; content: string; tokens: number }>;
  /** By path. */
  instructions: Map<string, { hash: string; size: number }>;
  /** By name, with the definition as it is written: never to be shown. */
  servers: Map<string, { type?: McpServer['type']; definition: unknown }>;
  /** The fields of the settings of Claude Code, never to be shown. */
  settings: Fields;
  /** Hash of the files that are not valid, and of the links out of the repository. */
  unread: Map<string, string | undefined>;
}

export async function readCommitHarness(tree: Tree): Promise<CommitHarness> {
  const unread: CommitHarness['unread'] = new Map(tree.outside);
  const refuse = (path: string) => unread.set(path, tree.files.get(path)?.hash);
  async function readFields(path: string): Promise<Fields> {
    try {
      const text = await tree.read(path);
      return text === undefined ? {} : asFields(JSON.parse(text));
    } catch {
      refuse(path);
      return {};
    }
  }
  const [settings, declared] = await Promise.all([
    readFields(SETTINGS),
    readFields(SERVERS),
  ]);

  const folders = new Map<string, string[]>();
  const instructions: CommitHarness['instructions'] = new Map();
  for (const [path, file] of tree.files) {
    if (INSTRUCTION.test(path)) instructions.set(path, file);
    const folder = SKILL.exec(path)?.[1];
    if (folder) folders.set(folder, [...(folders.get(folder) ?? []), path]);
  }

  const overrides = asFields(settings.skillOverrides);
  const skills: CommitHarness['skills'] = new Map();
  await inBatches([...folders], async ([folder, paths]) => {
    const main = paths.find(
      (path) => path.toLowerCase() === `${folder}/skill.md`.toLowerCase(),
    );
    if (!main) return;
    const text = await tree.read(main).catch(() => undefined);
    const { name, tokens, invalidYaml } = parseSkill(
      text ?? '',
      folder.slice(folder.lastIndexOf('/') + 1),
    );
    if (text === undefined || invalidYaml) refuse(main);
    const isOfClaude = folder.includes('.claude/skills/');
    const override = isOfClaude && Object.hasOwn(overrides, name) && overrides[name];
    const state = isState(override) ? override : 'on';
    const hashes = paths.map(
      (path) => `${path.slice(folder.length)} ${tree.files.get(path)?.hash}`,
    );
    skills.set(folder, {
      name,
      content: [state, ...hashes.sort()].join('\n'),
      tokens: isOfClaude ? tokensIn(state, tokens) : 0,
    });
  });

  const definitions = asFields(declared.mcpServers);
  const servers = new Map(
    listServers(definitions, SERVERS).map(({ name, type }) => [
      name,
      { ...(type && { type }), definition: definitions[name] },
    ]),
  );
  return {
    commit: tree.commit,
    skills,
    instructions,
    servers,
    settings,
    unread,
  };
}
