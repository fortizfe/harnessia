import { parse } from 'yaml';

export interface ParsedSkill {
  name: string;
  summary: string;
  invalidYaml: boolean;
}

const FRONTMATTER = /^---[ \t]*\n(?:([\s\S]*?)\n)?---[ \t]*(?:\n|$)/;

export function parseSkill(text: string, folderName: string): ParsedSkill {
  const source = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const match = FRONTMATTER.exec(source);
  const data = match ? readMapping(match[1] ?? '') : undefined;
  const unclosed = !match && /^---[ \t]*\n/.test(source);
  const body = match ? source.slice(match[0].length) : source;

  return {
    name: asText(data?.name) || folderName,
    summary: asText(data?.description) || firstParagraph(body),
    invalidYaml: unclosed || data === null,
  };
}

/** Returns null when the text is not a valid YAML mapping. */
function readMapping(yaml: string): Record<string, unknown> | null {
  try {
    const value: unknown = parse(yaml, { logLevel: 'error' }) ?? {};
    return typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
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
