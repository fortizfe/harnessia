import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createSettings } from './settings';

let base: string;
let file: string;

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'harnessia-settings-'));
  file = join(base, 'harnessia', 'config.json');
});
afterEach(() => rm(base, { recursive: true, force: true }));

it('keeps the rest when something changes, even at once', async () => {
  const settings = createSettings(file);
  expect(await settings.read()).toEqual({ saved: {}, isDamaged: false });

  await Promise.all([
    settings.change((save) => save({ folders: ['/code'] })),
    settings.change((save) => save({ base: '/code/base' })),
  ]);
  expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({
    folders: ['/code'],
    base: '/code/base',
  });

  await settings.change((save) => save({ base: undefined }));
  expect((await settings.read()).saved).toEqual({ folders: ['/code'] });
});

it('is valid without folders, before and after having a base', async () => {
  const settings = createSettings(file);

  await settings.change((save) => save({ base: '/code/base' }));
  expect(await settings.read()).toEqual({
    saved: { base: '/code/base' },
    isDamaged: false,
  });
  await settings.change((save) => save({ base: undefined }));
  expect(await settings.read()).toEqual({ saved: {}, isDamaged: false });
});

it('uses what is valid of a damaged file', async () => {
  const settings = createSettings(file);
  await settings.change((save) => save({}));
  await writeFile(file, '{"folders":["/code"],"base":7}');

  expect(await settings.read()).toEqual({
    saved: { folders: ['/code'] },
    isDamaged: true,
  });
});
