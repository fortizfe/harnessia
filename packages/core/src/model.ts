export interface ScanResult {
  /** Every agent that Harnessia knows. */
  agents: Agent[];
  skills: Skill[];
  warnings: Warning[];
  folders: SearchFolder[];
  repositories: Repository[];
  /** Skills that a repository tracks and that are not installed. */
  availableSkills: Skill[];
  /** The one that the user has chosen, if any. */
  base?: Base;
}

/** The repository with the harness that a team has agreed on. */
export interface Base {
  path: string;
  /** Its id. Missing when the scan does not find it. */
  repository?: string;
  /** Why it cannot be used. */
  problem?: string;
  /** Why the rest of the team may not have what is here. */
  unpublished?: string;
  /** What it offers. */
  parts: StartPart[];
  /** The other repositories, against it. */
  projects: BaseProject[];
  /** Ids of the repositories that the user says that do not follow it. */
  excluded: string[];
}

/** A repository against the base of the team. */
export interface BaseProject {
  /** Its id. */
  repository: string;
  /** Why it cannot be compared. */
  problem?: string;
  /** Of each part of the base that can be compared. */
  parts: PartState[];
  /** What can bring it up to date, and why the rest cannot. */
  updates: StartPart[];
  /** How many packages and servers it has that are not of the base. */
  extras: number;
}

/** It is up to date when there is nothing else than its id. */
export interface PartState {
  /** Id of the part of the base. */
  part: string;
  isMissing?: boolean;
  /** Commits, or versions as they were asked for. */
  outdated?: { installed: string; expected: string };
  /** Files that are not as they were installed, or are gone. */
  modified?: string[];
  /** Why it is not known if it is up to date. */
  unknown?: string;
}

export interface Agent {
  id: string;
  /** As its users call it. */
  name: string;
  /** It is set up on this machine. */
  isConfigured: boolean;
  /** It says how much each skill has been used. */
  hasUsage: boolean;
}

/** Where projects are looked for. */
export interface SearchFolder {
  path: string;
  /** The folder the command runs in: always searched, never saved. */
  current?: boolean;
  /** Why a saved folder is not searched. */
  problem?: string;
}

/** A scan as the API serves it. */
export interface ScanReport extends ScanResult {
  scannedAt: string;
}

export interface Repository {
  id: string;
  name: string;
  path: string;
  url?: string;
  /** Missing when git cannot read the repository. */
  state?: RepositoryState;
  /** Ids of its skills, installed or not. */
  skills: string[];
  /** What the agents load when they work in it, wherever it is installed. */
  loaded: LoadedSkill[];
  harness: Harness;
}

/** A plugin that is installed for a repository, whether it is on or not. */
export interface PluginState extends LoadedState {
  name: string;
}

/** Something of a repository that another one can start with. */
export interface StartPart {
  id: string;
  /** `package` when what it brings is not written down. */
  kind: 'skill' | 'plugin' | 'package' | 'server';
  name: string;
  /** Why it cannot be taken. */
  reason?: string;
  /** What to know if it is taken. */
  note?: string;
}

/** What starting a repository would do. */
export interface StartPlan {
  steps: UpdateStep[];
  files: { path: string; state: 'new' | 'changed' | 'removed' | 'taken' }[];
  /** What the installer says, for the user to read. */
  output: string;
}

/** What shapes an agent in a repository besides its skills. Never holds a secret. */
export interface Harness {
  /** It has an `apm.yml`, which says what its agents need. */
  isStarted: boolean;
  plugins: PluginState[];
  instructions: Instruction[];
  servers: McpServer[];
  hooks: HookSet[];
}

/** A file that agents read at the start of every session. */
export interface Instruction {
  path: string;
  /** In bytes. */
  size: number;
  /** Ids of the agents that read it. */
  agents: string[];
}

export interface McpServer {
  name: string;
  /** Missing when the agent would not accept its connection. */
  type?: 'stdio' | 'http' | 'sse' | 'ws';
  /** The file that declares it. */
  file: string;
  plugin?: string;
}

/** The hooks that a file declares for an event. */
export interface HookSet {
  event: string;
  count: number;
  file: string;
  plugin?: string;
}

/** The entry of a skill in the settings that are only of the user and of a repository. */
export interface Override {
  file: string;
  /** Missing when the file does not name the skill. */
  value?: SkillState;
  /** Stands for the content of the file, to know if it changes. */
  seen: string;
  /** Line for `.gitignore`, when git would take the file. */
  toIgnore?: string;
}

/** A skill that an agent loads in a repository, once for each installation. */
export interface LoadedSkill extends LoadedState {
  /** Id of the skill. */
  skill: string;
  agent: string;
  scope: Scope;
  /** Name of the plugin that brings it. */
  plugin?: string;
  /** Inside the repository, when it is only loaded in that folder. */
  folder?: string;
  /** Estimate of what it adds to every session. Missing when its state is not known. */
  tokens?: number;
}

export interface LoadedState {
  /** Missing when it is not known. */
  state?: SkillState;
  /** The settings file that says so, or the damaged one that could. */
  decidedBy?: string;
}

/**
 * `name-only` hides the description from the model, and `user-invocable-only` the whole
 * skill, which the user can still call.
 */
export type SkillState = 'on' | 'name-only' | 'user-invocable-only' | 'off';

export interface RepositoryState {
  /** Missing when no branch is checked out. */
  branch?: string;
  /** Missing before the first commit. */
  commit?: { id: string; date: string; subject: string };
  /** There are changes that are not committed. Missing when git could not look. */
  modified?: boolean;
  /** The changes that are not committed, if there are any. */
  changes?: {
    total: number;
    /** Only the first ones, when there are many. */
    files: FileChange[];
  };
  /**
   * Commits of the current branch in each of the last 52 weeks, oldest first. Missing
   * when they cannot all be counted, as in a shallow clone.
   */
  activity?: number[];
}

export interface FileChange {
  /** Inside the repository. It ends in `/` for a new folder, which counts as one. */
  path: string;
  status: 'modified' | 'new' | 'deleted' | 'conflicted';
}

/** What asking the remote of a repository says. */
export interface RemoteCheck {
  status: 'up-to-date' | 'updates' | 'unreachable' | 'not-comparable';
  reason?: string;
  checkedAt: string;
}

export interface Skill {
  /** Names the skill in the API, so that no request carries a path. */
  id: string;
  name: string;
  summary: string;
  realPath: string;
  installations: Installation[];
  origin: Origin;
  /** Missing only when the folder cannot be read. */
  version?: Version;
  tokens: SkillTokens;
  /** Missing when no use is recorded. */
  usage?: Usage;
  /** Hash of its files, when another skill has the same name. */
  content?: string;
}

/** Estimated tokens that a skill adds to every session of Claude Code. */
export interface SkillTokens {
  /** With its description. */
  listed: number;
  /** Only its name. */
  name: number;
}

/** In all the projects. Skills that share a name share it too. */
export interface Usage {
  count: number;
  lastUsed: string;
}

/** The content of a SKILL.md, as the API serves it. Untrusted. */
export interface SkillDocument {
  /** The frontmatter as written. */
  metadata?: string;
  body: string;
  invalidYaml: boolean;
}

export type Origin =
  /** A git repository on this machine that tracks the skill. */
  | { kind: 'repository'; name: string; path: string; url?: string }
  /** What an installer wrote down, not checked against anything. */
  | { kind: 'declared'; name: string; file: string; url?: string; folder?: string }
  | { kind: 'unknown' };

export interface Version {
  value: string;
  source: 'metadata' | 'plugin' | 'commit' | 'hash';
  date?: string;
  modified?: boolean;
}

export interface Installation {
  path: string;
  agent: string;
  scope: Scope;
  /** Folder of the project it is installed for, if it is not for the whole user. */
  project?: string;
  plugin?: Plugin;
}

export type Scope = 'personal' | 'project' | 'plugin' | 'synced';

export interface Plugin {
  /** `plugin@marketplace` when the marketplace is known. */
  name: string;
  version?: string;
  /** For whom it is installed, as the agent calls it: `user`, `project`… */
  scope?: string;
  /** The file that says so. */
  file: string;
}

export interface Warning {
  kind: WarningKind;
  paths: string[];
  message: string;
  /** Only for `plugin-versions`. */
  plugin?: {
    name: string;
    copies: PluginCopy[];
    /** Names of its skills that are in more than one version. */
    skills: string[];
    /** How to solve it. Only in the API, and when it is known. */
    update?: { id: string; steps: UpdateStep[] };
  };
}

/** A plugin installed for the whole user, or only for a project. */
export interface PluginCopy {
  /** Missing when the plugin does not say it. */
  version?: string;
  project?: string;
  /** As in `Plugin`. */
  scope?: string;
}

/** A command that updates a copy of a plugin, or what it needs before. */
export interface UpdateStep {
  command: string[];
  /** Where it runs, if that matters. */
  folder?: string;
}

export interface StepResult {
  ok: boolean;
  message: string;
  /** Those it left in the repository, at the end of a start. */
  files?: string[];
}

export type WarningKind =
  | 'broken-link'
  | 'circular-link'
  | 'missing-skill-file'
  | 'invalid-yaml'
  | 'unreadable'
  | 'duplicate-name'
  | 'plugin-versions'
  | 'git-missing'
  | 'git-failed'
  | 'search-folder'
  | 'invalid-config';

export interface AgentAdapter {
  id: string;
  /** As its users call it. */
  name: string;
  /** `folders` are the ones to look for projects in. */
  locate(folders: string[]): Promise<{
    roots: SkillRoot[];
    warnings: Warning[];
    /** Git repositories met while looking. */
    repositories?: string[];
    /** The agent is set up on this machine. */
    isConfigured?: boolean;
  }>;
  /** `instructions` are paths of files. Nothing it finds is run. */
  readHarness?(repository: string): Promise<{
    instructions: string[];
    plugins?: PluginState[];
    servers?: McpServer[];
    hooks?: HookSet[];
    warnings?: Warning[];
  }>;
  /** Undefined when the agent has no usage data. */
  readUsage?(): Promise<
    ((name: string, installation: Installation) => Usage | undefined) | undefined
  >;
  /** What the settings that apply in a repository say about each skill. */
  readStates?(repository: string): Promise<{
    stateOf(name: string, installation: Installation): LoadedState;
    warnings: Warning[];
  }>;
}

/** A folder that holds skills. */
export interface SkillRoot extends Omit<Installation, 'agent'> {
  /** Entries that are not skills. */
  skip?: string[];
  /** The folder is itself the skill. */
  isSkill?: boolean;
}
