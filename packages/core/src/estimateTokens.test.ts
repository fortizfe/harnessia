import { expect, it } from 'vitest';
import { parseSkill } from './parseSkill';

const tokens = (frontmatter: string) =>
  parseSkill(`---\n${frontmatter}\n---\nBody`, 'folder').tokens;

it('counts the name and the description, as Claude Code lists them', () => {
  // 9 and 27 characters, 2.7 in each token.
  expect(tokens('name: abcdefghi\ndescription: abcdefghijklmnopqr')).toEqual({
    listed: 10,
    name: 4,
  });
  expect(
    tokens('name: abcdefghi\ndescription: abcdefghi\nwhen_to_use: abcdefghi'),
  ).toEqual({ listed: 10, name: 4 });
});

it('stops where Claude Code cuts a long description', () => {
  const at = (length: number) => tokens(`description: ${'x'.repeat(length)}`).listed;

  expect(at(1535)).toBeLessThan(at(1536) + 1);
  expect(at(9000)).toBe(at(1536));
});

it('is nothing for a skill that the model does not see', () => {
  expect(tokens('description: Deploy\ndisable-model-invocation: true')).toEqual({
    listed: 0,
    name: 0,
  });
});
