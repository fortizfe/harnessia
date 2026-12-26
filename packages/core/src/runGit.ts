import { execFile } from 'node:child_process';
import { dirname } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

export interface GitOptions {
  /** Root of the repository to read. */
  repository?: string;
  /** Extra settings, which win over those of the repository. */
  config?: [name: string, value: string][];
  timeout?: number;
  /** Read only the settings of the user, not of a repository around. */
  outside?: boolean;
  /** Let git reach an https or ssh remote. Implies `outside`. */
  network?: boolean;
}

/**
 * The only way to run git: it must not run commands chosen by a repository, ask for
 * credentials or write anything, nor use the network unless `network` says so.
 */
export async function runGit(args: string[], options: GitOptions = {}): Promise<string> {
  const { repository, config = [], timeout = 10_000, network, outside } = options;
  // Behind some proxies, only the certificates of the user reach the remote.
  const inherited = Object.entries(process.env).filter(
    ([name]) => !/^GIT_/i.test(name) || (network && name === 'GIT_SSL_CAINFO'),
  );
  const settings = [
    ['core.fsmonitor', 'false'],
    ['core.hooksPath', '/dev/null'],
    ...config,
  ].flatMap(([name, value], i) => [
    [`GIT_CONFIG_KEY_${i}`, name],
    [`GIT_CONFIG_VALUE_${i}`, value],
  ]);

  const { stdout } = await run(
    'git',
    [
      '--no-pager',
      '--literal-pathspecs',
      ...(repository === undefined ? [] : ['-C', repository]),
      ...args,
    ],
    {
      // Windows looks for programs in the working folder first, so never use the repository.
      cwd: dirname(process.execPath),
      env: {
        ...Object.fromEntries(inherited),
        ...Object.fromEntries(settings),
        GIT_CONFIG_COUNT: String(settings.length / 2),
        GIT_ALLOW_PROTOCOL: network ? 'https:ssh' : 'none',
        // A repository that does not exist: git cannot then find one around its folder.
        ...(network || outside ? { GIT_DIR: '/dev/null' } : {}),
        ...(network ? { SSH_ASKPASS_REQUIRE: 'never', GCM_INTERACTIVE: 'never' } : {}),
        GIT_NO_LAZY_FETCH: '1',
        GIT_OPTIONAL_LOCKS: '0',
        GIT_TERMINAL_PROMPT: '0',
        // Without it, a broken repository would be answered by the one that contains it.
        ...(repository === undefined
          ? {}
          : { GIT_CEILING_DIRECTORIES: dirname(repository) }),
      },
      timeout,
      killSignal: 'SIGKILL',
      maxBuffer: 64 * 1024 * 1024,
      windowsHide: true,
    },
  );
  return stdout;
}

/** Why git cannot be used on this machine, if that is the case. */
export async function findGitProblem(): Promise<string | undefined> {
  try {
    const [, major, minor] = /(\d+)\.(\d+)/.exec(await runGit(['--version'])) ?? [];
    // Older versions ignore GIT_CONFIG_COUNT, which keeps repositories from running commands.
    const isRecent = Number(major) > 2 || (Number(major) === 2 && Number(minor) >= 31);
    return isRecent ? undefined : 'Git is older than 2.31.';
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT'
      ? 'Git is not installed.'
      : 'Git does not work on this computer.';
  }
}

/** Git exits with 1 when what it was asked for does not exist. */
export async function unlessAbsent(output: Promise<string>): Promise<string | undefined> {
  try {
    return await output;
  } catch (error) {
    if ((error as { code?: unknown }).code === 1) return undefined;
    throw error;
  }
}
