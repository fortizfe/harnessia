import { expect, it } from 'vitest';
import { apmReference } from './apmReference';

it.each([
  ['https://github.com/you/skills.git', 'skills/one', 'abc', 'you/skills/skills/one#abc'],
  ['git@github.com:you/skills.git', '', 'abc', 'you/skills#abc'],
  ['https://gitlab.com/you/skills', 'one', undefined, 'gitlab.com/you/skills/one'],
  [
    'ssh://git@git.example.com:22/you/skills.git',
    '',
    'a',
    'git.example.com/you/skills#a',
  ],
  ['https://gitlab.com/group/team/skills', '', 'abc', undefined],
  ['git@work:you/skills.git', '', 'abc', undefined],
  ['/srv/skills.git', '', 'abc', undefined],
  ['https://github.com/--force/x', '', 'abc', undefined],
  ['https://github.com/you/skills', '../x', 'abc', undefined],
  ['https://github.com/you/skills', 'a b#c', 'abc', undefined],
])('%s %s', (url, path, commit, expected) => {
  expect(apmReference({ url, path, commit })).toBe(expected);
});
