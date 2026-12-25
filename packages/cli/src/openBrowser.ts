import { spawn } from 'node:child_process';

function opener(): string[] {
  if (process.platform === 'darwin') return ['open'];
  if (process.platform !== 'win32') return ['xdg-open'];
  // Full path: Windows would look for a bare `cmd` in the current folder first.
  return [process.env.ComSpec ?? 'C:\\Windows\\System32\\cmd.exe', '/c', 'start'];
}

/** Best effort: the URL is already printed if this does not work. */
export function openBrowser(url: string): void {
  const [command = '', ...args] = opener();
  spawn(command, [...args, url], { stdio: 'ignore', detached: true })
    .on('error', () => {})
    .unref();
}
