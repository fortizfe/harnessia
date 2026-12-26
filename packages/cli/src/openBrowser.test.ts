import { spawn } from 'node:child_process';
import { dirname } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openBrowser } from './openBrowser';

vi.mock('node:child_process', () => ({
  spawn: vi.fn(() => ({ on: vi.fn().mockReturnThis(), unref: vi.fn() })),
}));

const real = process.platform;
const on = (platform: NodeJS.Platform) =>
  Object.defineProperty(process, 'platform', { value: platform });

afterEach(() => {
  on(real);
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('openBrowser', () => {
  // Windows looks for a bare program name in the current folder before anywhere else.
  it.each([
    ['D:\\Windows\\System32\\cmd.exe', 'D:\\Windows\\System32\\cmd.exe'],
    [undefined, 'C:\\Windows\\System32\\cmd.exe'],
  ])('runs cmd by its full path on Windows (ComSpec %s)', (comSpec, expected) => {
    on('win32');
    vi.stubEnv('ComSpec', comSpec);

    openBrowser('http://127.0.0.1:1/#key');

    expect(spawn).toHaveBeenCalledWith(
      expected,
      ['/c', 'start', 'http://127.0.0.1:1/#key'],
      expect.anything(),
    );
  });

  it('does not keep the current folder in use', () => {
    openBrowser('http://127.0.0.1:1/#key');

    const options = expect.objectContaining({ cwd: dirname(process.execPath) });
    expect(spawn).toHaveBeenCalledWith(expect.anything(), expect.anything(), options);
  });

  it.each([
    ['darwin', 'open'],
    ['linux', 'xdg-open'],
  ] as const)('opens the address on %s', (platform, command) => {
    on(platform);

    openBrowser('http://127.0.0.1:1/#key');

    expect(spawn).toHaveBeenCalledWith(
      command,
      ['http://127.0.0.1:1/#key'],
      expect.anything(),
    );
  });
});
