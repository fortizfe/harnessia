import { describe, expect, it } from 'vitest';
import { publicUrl, repositoryName } from './publicUrl';

describe('publicUrl', () => {
  it.each([
    ['https://github.com/you/repo.git', 'https://github.com/you/repo.git'],
    ['https://user:secret@github.com/you/repo.git', 'https://github.com/you/repo.git'],
    ['https://secret@github.com/you/repo.git', 'https://github.com/you/repo.git'],
    ['https://a:se@cret@github.com/you/repo', 'https://github.com/you/repo'],
    [
      'https://git.example/r.git?private_token=secret#secret',
      'https://git.example/r.git',
    ],
    ['ssh://git:secret@host.example:2222/you/repo', 'ssh://host.example:2222/you/repo'],
    ['git@github.com:you/repo.git', 'git@github.com:you/repo.git'],
    ['/srv/git/repo.git', '/srv/git/repo.git'],
    ['@scope/package', '@scope/package'],
    ['C:\\repos\\one', 'C:\\repos\\one'],
  ])('shows %s without secrets', (url, expected) => {
    expect(publicUrl(url)).toBe(expected);
  });

  it.each([
    'https://user:secret@',
    'user:secret@github.com:you/repo',
    'https:/user:secret@github.com/you/repo',
    'https//user:secret@github.com/you/repo',
    'https//secret@github.com/you/repo',
    'ext::sh -c "echo secret"',
    '',
  ])('shows nothing when it cannot be sure: %s', (url) => {
    expect(publicUrl(url)).toBeUndefined();
  });
});

describe('repositoryName', () => {
  it.each([
    ['https://github.com/you/repo.git', 'you/repo'],
    ['https://gitlab.com/group/team/repo/', 'group/team/repo'],
    ['git@github.com:you/repo.git', 'you/repo'],
    ['/srv/git/repo.git', undefined],
    ['C:\\repos\\one', undefined],
    ['file:///srv/git/repo.git', undefined],
  ])('names %s', (url, expected) => {
    expect(repositoryName(url)).toBe(expected);
  });
});
