import { expect, it } from 'vitest';
import { findRepeated } from './findRepeated';
import type { Installation, Skill } from './model';

const skill = (name: string, realPath: string, ...from: Partial<Installation>[]) =>
  ({
    name,
    realPath,
    installations: from.map((one) => ({
      path: realPath,
      agent: 'a',
      scope: 'plugin',
      ...one,
    })),
  }) as Skill;
const plugin = (name: string, version?: string, project?: string, scope?: string) => ({
  plugin: { name, version, scope, file: '/list' },
  ...(project && { project }),
});
const kinds = (skills: Skill[]) => findRepeated(skills).map((one) => one.kind);

it('gives one warning for a plugin in several versions', () => {
  const user = plugin('p@m', '5.4.0');
  const project = plugin('p@m', '4.10.0', '/code/app');
  const skills = ['a', 'b'].flatMap((name) => [
    skill(name, `/4/${name}`, project),
    skill(name, `/5/${name}`, user),
  ]);

  expect(findRepeated([...skills, skill('only', '/5/only', user)])).toEqual([
    {
      kind: 'plugin-versions',
      paths: ['/4/a', '/5/a', '/4/b', '/5/b'],
      message: 'The plugin "p@m" is installed in 2 versions',
      plugin: {
        name: 'p@m',
        copies: [{ version: '5.4.0' }, { version: '4.10.0', project: '/code/app' }],
        skills: ['a', 'b'],
      },
    },
  ]);
});

it('says nothing of copies with the same content, nor of those of two agents', () => {
  const copy = (path: string, content: string, agent = 'a') => ({
    ...skill('x', path, { scope: 'personal', agent }),
    content,
  });

  expect(kinds([copy('/1', 'same'), copy('/2', 'same')])).toEqual([]);
  expect(kinds([copy('/1', 'one'), copy('/2', 'two', 'b')])).toEqual([]);
  expect(kinds([copy('/1', 'one'), copy('/2', 'two')])).toEqual(['duplicate-name']);
});

it('gives every copy, also those that share a folder', () => {
  const [warning] = findRepeated([
    skill('a', '/1/a', plugin('p', '1', '/y'), plugin('p', '1', '/x')),
    skill('a', '/2/a', plugin('p', '2')),
  ]);

  expect(warning?.message).toContain('2 versions');
  expect(warning?.plugin?.copies).toEqual([
    { version: '2' },
    { version: '1', project: '/x' },
    { version: '1', project: '/y' },
  ]);
});

it('tells apart two ways of installing it in a project', () => {
  const [warning] = findRepeated([
    skill(
      'a',
      '/1/a',
      plugin('p', '1', '/x', 'project'),
      plugin('p', '1', '/x', 'local'),
    ),
    skill('a', '/2/a', plugin('p', '2', undefined, 'user')),
  ]);

  expect(warning?.plugin?.copies.map(({ scope }) => scope).sort()).toEqual([
    'local',
    'project',
    'user',
  ]);
});

it('gives also the copies whose skills have other names', () => {
  const skills = [
    skill('a', '/1/a', plugin('p', '1', '/x')),
    skill('a', '/2/a', plugin('p', '2')),
    skill('old', '/0/old', plugin('p', '0', '/y')),
  ];

  const [warning] = findRepeated(skills);

  expect(warning?.message).toContain('3 versions');
  expect(warning?.plugin?.copies).toContainEqual({ version: '0', project: '/y' });
  expect(warning?.plugin?.skills).toEqual(['a']);
});

it('gives a warning for each plugin', () => {
  const skills = ['p', 'q'].flatMap((name) => [
    skill(name, `/1/${name}`, plugin(name, '1', '/x')),
    skill(name, `/2/${name}`, plugin(name, '2')),
  ]);

  expect(findRepeated(skills).map((one) => one.plugin?.name)).toEqual(['p', 'q']);
});

it('counts a version that is not known as another one', () => {
  const skills = [
    skill('a', '/1/a', plugin('p', undefined, '/x')),
    skill('a', '/2/a', plugin('p', '2')),
  ];

  expect(findRepeated(skills)[0]?.plugin?.copies).toEqual([
    { version: '2' },
    { project: '/x' },
  ]);
});

it('says nothing of a folder that the user and a project share', () => {
  expect(kinds([skill('a', '/1/a', plugin('p', '1'), plugin('p', '1', '/x'))])).toEqual(
    [],
  );
});

it.each([
  ['two folders', [{ scope: 'personal' }], [{ scope: 'project' }]],
  ['two plugins', [plugin('p', '1')], [plugin('q', '2')]],
  ['a plugin that repeats it', [plugin('p', '1')], [plugin('p', '1')]],
  [
    'a synced copy',
    [plugin('p', '1')],
    [{ ...plugin('p', '2'), scope: 'synced' as const }],
  ],
] as [string, Partial<Installation>[], Partial<Installation>[]][])(
  'keeps the warning of a repeated name for %s',
  (_, one, two) => {
    const skills = [skill('a', '/1/a', ...one), skill('a', '/2/a', ...two)];

    expect(findRepeated(skills)).toEqual([
      {
        kind: 'duplicate-name',
        paths: ['/1/a', '/2/a'],
        message: 'Different skills are named "a"',
      },
    ]);
  },
);

it('keeps both when updating the plugin would not be enough', () => {
  const old = plugin('p', '1', '/x');
  const last = skill('a', '/2/a', plugin('p', '2'));

  const other = skill('a', '/mine/a', { scope: 'personal' });
  expect(kinds([skill('a', '/1/a', old), last, other])).toEqual([
    'plugin-versions',
    'duplicate-name',
  ]);
  // Its folder is also linked as a personal skill.
  expect(kinds([skill('a', '/1/a', old, { scope: 'personal' }), last])).toEqual([
    'plugin-versions',
    'duplicate-name',
  ]);
});
