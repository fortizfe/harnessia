import { expect, it } from 'vitest';
import { readReference } from './readReference';

const github = 'https://github.com/you/skills';

it.each([
  ['you/skills', { url: github, path: '' }],
  ['you/skills/a/b#v1.2.0', { url: github, path: 'a/b', commit: 'v1.2.0' }],
  ['you/skills#^1.0', { url: github, path: '', commit: '^1.0' }],
  ['gitlab.com/you/skills/a', { url: 'https://gitlab.com/you/skills', path: 'a' }],
  [`${github}.git#main`, { url: `${github}.git`, path: '', commit: 'main' }],
  ['git@github.com:you/x.git', { url: 'git@github.com:you/x.git', path: '' }],
  [
    { git: `${github}.git`, path: 'a', ref: 'main' },
    { url: `${github}.git`, path: 'a', commit: 'main' },
  ],
])('knows %j', (dependency, expected) => {
  expect(readReference(dependency)).toEqual(expected);
});

it.each([
  './packages/one',
  '../one',
  'one',
  'one@market',
  '--force',
  '--force/x',
  'you/skills#a b',
  '',
  7,
  null,
  { path: './one' },
  { git: 'parent', path: 'a' },
])('does not know %j', (dependency) => {
  expect(readReference(dependency)).toBeUndefined();
});
