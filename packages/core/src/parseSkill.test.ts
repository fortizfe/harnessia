import { describe, expect, it } from 'vitest';
import { parseSkill } from './parseSkill';

const parse = (text: string) => parseSkill(text, 'folder');

describe('parseSkill', () => {
  it('takes name and summary from the frontmatter', () => {
    expect(
      parse('---\nname: my-skill\ndescription: Does things\n---\n# Title\n\nBody'),
    ).toMatchObject({
      name: 'my-skill',
      summary: 'Does things',
      invalidYaml: false,
    });
  });

  it('falls back to the first paragraph, skipping headings, comments and code', () => {
    const body =
      '# Title\n\n<!-- note -->\n\n```sh\nrm -rf x\n\nls\n```\n\n## Sub\nFirst line\nsecond line\n\nOther';
    expect(parse(`---\nname: a\n---\n${body}`).summary).toBe('First line second line');
  });

  it.each([
    ['indented', '  ```sh\nrm -rf x\n  ```\n\nReal text'],
    ['longer than the ones inside', '````md\n```\nrm -rf x\n````\n\nReal text'],
    ['never closed', 'Real text\n\n```sh\nrm -rf x'],
    ['never closed, with nothing before', '```sh\n\nrm -rf x\n\nReal text'],
  ])('never takes the summary from a code block that is %s', (kind, body) => {
    const expected = kind === 'never closed, with nothing before' ? '' : 'Real text';
    expect(parse(body).summary).toBe(expected);
  });

  it('leaves the summary empty when there is nothing to take', () => {
    expect(parse('# Only a title\n').summary).toBe('');
    expect(parse('').summary).toBe('');
  });

  it('uses the folder name without frontmatter, with no problem reported', () => {
    expect(parse('Just text')).toMatchObject({
      name: 'folder',
      summary: 'Just text',
      invalidYaml: false,
    });
  });

  it('accepts an empty frontmatter', () => {
    expect(parse('---\n---\nText')).toMatchObject({
      name: 'folder',
      summary: 'Text',
      invalidYaml: false,
    });
  });

  it('reports invalid YAML and keeps the folder name', () => {
    expect(parse('---\nname: [broken\n---\nText')).toMatchObject({
      name: 'folder',
      summary: 'Text',
      invalidYaml: true,
    });
  });

  it('reports a frontmatter that is not a mapping or is never closed', () => {
    expect(parse('---\njust a string\n---\nText').invalidYaml).toBe(true);
    expect(parse('---\nname: a\n\nText').invalidYaml).toBe(true);
  });

  it('ignores values that are not text', () => {
    expect(parse('---\nname: 3\ndescription: [a]\n---\nText')).toMatchObject({
      name: 'folder',
      summary: 'Text',
    });
  });

  it.each([
    ['1.0', '1.0'],
    ['"2.3.4"', '2.3.4'],
    ['2026-01-02', '2026-01-02'],
    ['', undefined],
    ['[1, 2]', undefined],
  ])('reads metadata.version %s as written', (written, expected) => {
    expect(parse(`---\nmetadata:\n  version: ${written}\n---\n`).version).toBe(expected);
  });

  it('has no version without metadata, even with a top-level one', () => {
    expect(parse('---\nversion: 9\n---\n').version).toBeUndefined();
    expect(parse('---\nmetadata: text\n---\n').version).toBeUndefined();
  });

  it('handles Windows line endings and a byte order mark', () => {
    expect(parse('\uFEFF---\r\nname: win\r\ndescription: ok\r\n---\r\n')).toMatchObject({
      name: 'win',
      summary: 'ok',
    });
  });
});
