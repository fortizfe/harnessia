import { isScalar, parseDocument } from 'yaml';
import { estimateTokens } from './estimateTokens';
import type { SkillTokens } from './model';

export interface ParsedSkill {
  name: string;
  summary: string;
  invalidYaml: boolean;
  version?: string;
  tokens: SkillTokens;
  /** The frontmatter as written. */
  metadata?: string;
  body: string;
}

const FRONTMATTER = /^---[ \t]*\n(?:([\s\S]*?)\n)?---[ \t]*(?:\n|$)/;

export function parseSkill(text: string, folderName: string): ParsedSkill {
  const source = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const match = FRONTMATTER.exec(source);
  const frontmatter = match ? readFrontmatter(match[1] ?? '') : undefined;
  const data = frontmatter?.data;
  const unclosed = !match && /^---[ \t]*\n/.test(source);
  const body = match ? source.slice(match[0].length) : source;

  const name = asText(data?.name) || folderName;
  const summary = asText(data?.description) || firstParagraph(body);
  const isHidden = data?.['disable-model-invocation'] === true;

  return {
    name,
    summary,
    tokens: isHidden
      ? { listed: 0, name: 0 }
      : estimateTokens(name, summary + asText(data?.when_to_use)),
    invalidYaml: unclosed || frontmatter === null,
    version: frontmatter?.version,
    metadata: match ? (match[1] ?? '') : undefined,
    body,
  };
}

/** Returns null when the text is not a valid YAML mapping. */
function readFrontmatter(yaml: string) {
  try {
    const document = parseDocument(yaml, { logLevel: 'error' });
    const value: unknown = document.toJS() ?? {};
    if (document.errors.length > 0 || typeof value !== 'object' || Array.isArray(value)) {
      return null;
    }
    // The text as written: as a number, version 1.0 would become 1.
    const version = document.getIn(['metadata', 'version'], true);
    return {
      data: value as Record<string, unknown>,
      version: isScalar(version) ? version.source?.trim() || undefined : undefined,
    };
  } catch {
    return null;
  }
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function firstParagraph(body: string): string {
  const prose = body
    .replace(/<!--[\s\S]*?-->/g, '')
    // A fence may be indented up to three spaces and, unclosed, runs to the end.
    .replace(/^ {0,3}(`{3,}|~{3,})[\s\S]*?(^ {0,3}\1.*$|(?![\s\S]))/gm, '')
    .replace(/^(#{1,6}\s.*|---+)$/gm, '');
  const paragraph = prose.split(/\n\s*\n/).find((block) => block.trim());
  return paragraph ? paragraph.trim().replace(/\s*\n\s*/g, ' ') : '';
}
