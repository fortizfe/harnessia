export interface ScanResult {
  skills: Skill[];
  warnings: Warning[];
}

/** A scan as the API serves it. */
export interface ScanReport extends ScanResult {
  scannedAt: string;
}

export interface Skill {
  name: string;
  summary: string;
  realPath: string;
  installations: Installation[];
  origin: Origin;
  /** Missing only when the folder cannot be read. */
  version?: Version;
}

export type Origin =
  /** A git repository on this machine that tracks the skill. */
  | { kind: 'repository'; name: string; path: string; url?: string }
  /** What an installer wrote down, not checked against anything. */
  | { kind: 'declared'; name: string; file: string; url?: string }
  | { kind: 'unknown' };

export interface Version {
  value: string;
  source: 'metadata' | 'commit' | 'hash';
  date?: string;
  modified?: boolean;
}

export interface Installation {
  path: string;
  agent: string;
  scope: string;
}

export interface Warning {
  kind: WarningKind;
  paths: string[];
  message: string;
}

export type WarningKind =
  | 'broken-link'
  | 'circular-link'
  | 'missing-skill-file'
  | 'invalid-yaml'
  | 'unreadable'
  | 'duplicate-name'
  | 'git-missing'
  | 'git-failed';

export interface AgentAdapter {
  id: string;
  locate(): Promise<SkillRoot[]>;
}

export interface SkillRoot {
  path: string;
  scope: string;
  skip: string[];
}
