import type { RemoteCheck } from './model';
import { repositoryRemote } from './repositoryRemote';
import { runGit, unlessAbsent } from './runGit';

/** `https://…`, `ssh://…` or `host:path`. Two characters, so that `C:` is not a host. */
const ADDRESS = /^((https|ssh|git\+ssh|ssh\+git):\/\/|(?![a-z+]+:\/\/)[^/\\]{2,}:(?!:))/i;

/**
 * Asks the remote for the last commit of the branch: the only use of the network. Git
 * runs outside the repository, so that nothing it sets up takes part.
 */
export async function checkRemote(root: string, timeout = 20_000): Promise<RemoteCheck> {
  const result = (status: RemoteCheck['status'], reason?: string): RemoteCheck => ({
    status,
    ...(reason && { reason }),
    checkedAt: new Date().toISOString(),
  });

  const remote = await repositoryRemote(root);
  if ('reason' in remote) return result('not-comparable', remote.reason);
  const { url, ref } = remote;
  // `name::address` runs a helper program; an IPv6 address has `::` further on.
  if (!ADDRESS.test(url) || /^[a-z0-9+.-]+::/i.test(url)) {
    return result('not-comparable', 'Only https and ssh remotes can be checked.');
  }

  let output: string;
  try {
    output = await runGit(['ls-remote', '--exit-code', 'harnessia', ref], {
      network: true,
      timeout,
      config: [
        // Not an argument: the address may carry a token, and others can list processes.
        ['remote.harnessia.url', url],
        ['core.sshCommand', await sshCommand()],
        ['core.askPass', ''],
        ['credential.interactive', 'false'],
        ['http.lowSpeedLimit', '1'],
        ['http.lowSpeedTime', '15'],
      ],
    });
  } catch (error) {
    const { code, killed } = error as { code?: unknown; killed?: boolean };
    const branch = ref.replace(/^refs\/heads\//, '');
    if (code === 2) {
      return result('not-comparable', `The remote has no branch “${branch}”.`);
    }
    return result(
      'unreachable',
      killed
        ? 'The remote did not answer in time.'
        : 'Git could not connect. Check the address, your connection and your credentials.',
    );
  }

  // The pattern also matches longer names that end like the branch; accept only a hash.
  const tip = output
    .split('\n')
    .map((line) => line.split('\t'))
    .find(([, name]) => name === ref)?.[0];
  if (!tip || !/^[0-9a-f]{40,64}$/.test(tip)) {
    return result('not-comparable', 'The remote did not give a commit for this branch.');
  }
  // Fails when the commit is not here or is not part of the branch.
  const included = await runGit(['merge-base', '--is-ancestor', tip, 'HEAD'], {
    repository: root,
  }).then(
    () => true,
    () => false,
  );
  return result(included ? 'up-to-date' : 'updates');
}

/** The `ssh` of the user, chosen as git does, told never to ask or wait for ever. */
async function sshCommand(): Promise<string> {
  const { GIT_SSH_COMMAND, GIT_SSH } = process.env;
  const configured = async () => {
    const args = ['config', '--get', 'core.sshCommand'];
    return (await unlessAbsent(runGit(args, { outside: true })))?.trimEnd();
  };
  const command =
    GIT_SSH_COMMAND || (await configured()) || (GIT_SSH ? `"${GIT_SSH}"` : 'ssh');
  // PuTTY does not take the options of OpenSSH.
  if (/plink(\.exe)?"?$/i.test(command)) return `${command} -batch`;
  return `${command} -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=5 -o ServerAliveCountMax=3`;
}
