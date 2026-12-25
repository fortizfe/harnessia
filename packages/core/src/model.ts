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
  | 'duplicate-name';

export interface AgentAdapter {
  id: string;
  locate(): Promise<SkillRoot[]>;
}

export interface SkillRoot {
  path: string;
  scope: string;
  skip: string[];
}
