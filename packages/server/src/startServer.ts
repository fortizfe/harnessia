import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, relative, sep } from 'node:path';
import {
  checkRemote,
  type Override,
  type Repository,
  readSkillDocument,
  type ScanReport,
  type ScanResult,
  type StepResult,
  type UpdateStep,
} from '@harnessia/core';
import { addUpdates, type PlanUpdate } from './addUpdates';
import { createStarts, type Starter } from './createStarts';
import { readBody } from './readBody';

export interface PanelServer {
  url: string;
  address: string;
  close(): Promise<void>;
}

const HEADERS = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; " +
    "connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-store',
};

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const BUSY = 'Another change is under way.';

interface Asset {
  type: string;
  body: Buffer;
}

export async function startServer(options: {
  scan: () => Promise<ScanResult>;
  /** Changes to the search folders. `add` gives the reason when it refuses one. */
  folders: {
    add: (path: string) => Promise<string | undefined>;
    remove: (path: string) => Promise<void>;
  };
  /** Remembers the base of the team, or none. Gives the reason when it refuses it. */
  chooseBase: (repository?: Repository) => Promise<string | undefined>;
  /** Remembers that a repository does not follow the base, or that it does again. */
  excludeProject: (path: string, isExcluded: boolean) => Promise<string | undefined>;
  /** How to update the plugins that are in several versions, and turn one on or off. */
  updates: {
    plan: PlanUpdate;
    toggle: (
      plugin: string,
      action: 'enable' | 'disable',
      repository: string,
    ) => UpdateStep | undefined;
    run: (step: UpdateStep) => Promise<StepResult>;
  };
  /** Whether a skill is on for the user in one repository. */
  overrides: {
    read: (repository: string, name: string) => Promise<Override | { problem: string }>;
    write: (
      repository: string,
      name: string,
      value: unknown,
      seen: unknown,
    ) => Promise<Override | { problem: string }>;
  };
  /** Starts the harness of a repository with parts of another. */
  starter: Starter;
  assetsDir: string;
}): Promise<PanelServer> {
  const assets = await loadAssets(options.assetsDir);
  // Only who has the address we print may read the scan, not other users of the machine.
  // shortcut: while the browser starts, the address is visible in the process list; hand
  // it over through a private file if shared machines ever matter that much.
  const token = randomBytes(32).toString('base64url');
  let running: Promise<ScanReport> | undefined;
  let last: ScanReport | undefined;
  /** One change to the agents at a time, whatever tab it comes from. */
  let changing = false;
  const starts = createStarts(options.starter);

  function report(): Promise<ScanReport> {
    if (running) return running;
    const current = options
      .scan()
      .then((result) => {
        const warnings = addUpdates(result.warnings, options.updates.plan);
        const done = { ...result, warnings, scannedAt: new Date().toISOString() };
        if (running === current) last = done;
        return done;
      })
      .finally(() => {
        // After a change of folders, another scan may have taken its place.
        if (running === current) running = undefined;
      });
    running = current;
    return current;
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const send = (status: number, type: string, body: string | Buffer) => {
      response.writeHead(status, { ...HEADERS, 'Content-Type': type }).end(body);
    };
    const json = (status: number, value: unknown) =>
      send(status, 'application/json', JSON.stringify(value));

    /** Answers with what `work` gives. Only one change at a time, and the next scan is new. */
    const reply = async (
      isChange: boolean,
      work: () => Promise<[status: number, value: unknown]>,
    ) => {
      if (isChange && changing) return json(409, { error: BUSY });
      if (isChange) changing = true;
      try {
        return json(...(await work()));
      } catch (error) {
        console.error(error);
        return json(500, { error: 'It failed. See the terminal for details.' });
      } finally {
        if (isChange) {
          changing = false;
          // What was scanned before no longer holds.
          running = undefined;
          last = undefined;
        }
      }
    };

    /** A line for each result as it comes. It goes on if the browser leaves. */
    const stream = async (results: AsyncIterable<StepResult>) => {
      response.writeHead(200, { ...HEADERS, 'Content-Type': 'application/x-ndjson' });
      response.flushHeaders();
      for await (const result of results) response.write(`${JSON.stringify(result)}\n`);
      response.end();
    };

    if (!isLocal(request)) return json(403, { error: 'Forbidden' });

    // The only operation that takes a path; `folders` checks it before using it.
    if (request.url === '/api/folders') {
      if (!hasToken(request, token)) return json(401, { error: 'Missing session key' });
      const { method } = request;
      if (method !== 'POST' && method !== 'DELETE')
        return json(405, { error: 'Method not allowed' });
      const path = (await readBody(request))?.path;
      if (typeof path !== 'string') return json(400, { error: 'Invalid request' });
      try {
        const refused =
          method === 'POST'
            ? await options.folders.add(path)
            : await options.folders.remove(path);
        if (refused) return json(422, { error: refused });
        running = undefined;
        last = undefined;
        return json(200, {});
      } catch (error) {
        console.error(error);
        return json(500, {
          error: 'It could not be saved. See the terminal for details.',
        });
      }
    }

    // POST, as it uses the network. The id is only compared with those of the last scan.
    const check = /^\/api\/repositories\/([^/]+)\/check$/.exec(request.url ?? '');
    if (check) {
      if (!hasToken(request, token)) return json(401, { error: 'Missing session key' });
      if (request.method !== 'POST') return json(405, { error: 'Method not allowed' });
      try {
        const { repositories } = last ?? (await report());
        const repository = repositories.find((candidate) => candidate.id === check[1]);
        if (!repository) return json(404, { error: 'Not found' });
        return json(200, await checkRemote(repository.path));
      } catch (error) {
        console.error(error);
        return json(500, {
          error: 'The check failed. See the terminal for details.',
        });
      }
    }

    // The id stands for the commands that were on screen: no command comes from outside.
    const update = /^\/api\/plugins\/([^/]+)\/update$/.exec(request.url ?? '');
    if (update) {
      if (!hasToken(request, token)) return json(401, { error: 'Missing session key' });
      if (request.method !== 'POST') return json(405, { error: 'Method not allowed' });
      if (changing) return json(409, { error: BUSY });
      changing = true;
      try {
        const { warnings } = await report();
        const found = warnings.find(({ plugin }) => plugin?.update?.id === update[1]);
        if (!found?.plugin?.update) {
          const error = 'The copies of this plugin have changed. Review them again.';
          return json(409, { error });
        }
        const { steps } = found.plugin.update;
        await stream(
          (async function* () {
            for (const step of steps) yield options.updates.run(step);
          })(),
        );
      } catch (error) {
        console.error(error);
        if (response.headersSent) response.destroy();
        else json(500, { error: 'The update failed. See the terminal for details.' });
      } finally {
        changing = false;
        // What was scanned before no longer holds.
        running = undefined;
        last = undefined;
      }
      return;
    }

    // The path and the name are those of the last scan: only ids come from outside.
    const override = /^\/api\/repositories\/([^/]+)\/skills\/([^/]+)\/override$/.exec(
      request.url ?? '',
    );
    if (override) {
      if (!hasToken(request, token)) return json(401, { error: 'Missing session key' });
      const { method } = request;
      if (method !== 'GET' && method !== 'PUT')
        return json(405, { error: 'Method not allowed' });
      const body = method === 'PUT' ? await readBody(request) : undefined;
      if (method === 'PUT' && !body) return json(400, { error: 'Invalid request' });
      return reply(body !== undefined, async () => {
        const { repositories, skills } = last ?? (await report());
        const repository = repositories.find(({ id }) => id === override[1]);
        const skill = skills.find(({ id }) => id === override[2]);
        // Only the settings of some agents are known, and they do not rule plugins.
        const isOwn = repository?.loaded.some(
          (one) =>
            one.skill === skill?.id &&
            (one.scope === 'personal' || one.scope === 'project') &&
            (one.state || one.decidedBy),
        );
        if (!repository || !skill || !isOwn) return [404, { error: 'Not found' }];
        const answer = body
          ? await options.overrides.write(
              repository.path,
              skill.name,
              body.value,
              body.seen,
            )
          : await options.overrides.read(repository.path, skill.name);
        if ('problem' in answer) return [422, { error: answer.problem }];
        return [200, answer];
      });
    }

    // GET gives the command and POST runs it. The name is only compared with the scan.
    const toggle =
      /^\/api\/repositories\/([^/]+)\/plugins\/([^/]+)\/(enable|disable)$/.exec(
        request.url ?? '',
      );
    if (toggle) {
      if (!hasToken(request, token)) return json(401, { error: 'Missing session key' });
      const { method } = request;
      if (method !== 'GET' && method !== 'POST')
        return json(405, { error: 'Method not allowed' });
      return reply(method === 'POST', async () => {
        const { repositories } = last ?? (await report());
        const repository = repositories.find(({ id }) => id === toggle[1]);
        const plugin = repository?.harness.plugins.find(
          ({ name }) => encodeURIComponent(name) === toggle[2],
        );
        if (!repository || !plugin) return [404, { error: 'Not found' }];
        const action = toggle[3] === 'enable' ? 'enable' : 'disable';
        const step = options.updates.toggle(plugin.name, action, repository.path);
        if (!step)
          return [422, { error: 'The name of this plugin cannot go in a command.' }];
        return [200, method === 'POST' ? await options.updates.run(step) : step];
      });
    }

    // The id of the base of the team, or null for none. It only changes our own file.
    if (request.url === '/api/base') {
      if (!hasToken(request, token)) return json(401, { error: 'Missing session key' });
      if (request.method !== 'PUT') return json(405, { error: 'Method not allowed' });
      const id = (await readBody(request))?.repository;
      if (id !== null && typeof id !== 'string')
        return json(400, { error: 'Invalid request' });
      return reply(true, async () => {
        const { repositories } = last ?? (await report());
        const repository = repositories.find((one) => one.id === id);
        if (id !== null && !repository) return [404, { error: 'Not found' }];
        const problem = await options.chooseBase(repository);
        return problem ? [422, { error: problem }] : [200, {}];
      });
    }

    // Whether a repository is out of the map of the team. It only changes our own file.
    const project = /^\/api\/base\/projects\/([^/]+)$/.exec(request.url ?? '');
    if (project) {
      if (!hasToken(request, token)) return json(401, { error: 'Missing session key' });
      if (request.method !== 'PUT') return json(405, { error: 'Method not allowed' });
      const isExcluded = (await readBody(request))?.isExcluded;
      if (typeof isExcluded !== 'boolean') return json(400, { error: 'Invalid request' });
      return reply(true, async () => {
        const { repositories } = last ?? (await report());
        const repository = repositories.find((one) => one.id === project[1]);
        if (!repository) return [404, { error: 'Not found' }];
        const problem = await options.excludeProject(repository.path, isExcluded);
        return problem ? [422, { error: problem }] : [200, {}];
      });
    }

    // GET lists what one repository can take from another, and POST rehearses it.
    const start = /^\/api\/repositories\/([^/]+)\/start\/([^/]+)$/.exec(
      request.url ?? '',
    );
    if (start) {
      if (!hasToken(request, token)) return json(401, { error: 'Missing session key' });
      const { method } = request;
      if (method !== 'GET' && method !== 'POST')
        return json(405, { error: 'Method not allowed' });
      const body = method === 'POST' ? await readBody(request) : undefined;
      if (method === 'POST' && !body) return json(400, { error: 'Invalid request' });
      return reply(false, async () => {
        const { repositories, skills, base } = last ?? (await report());
        const target = repositories.find(({ id }) => id === start[1]);
        const source = repositories.find(({ id }) => id === start[2]);
        if (!target || !source || target === source) return [404, { error: 'Not found' }];
        if (await options.starter.isStarted(target.path))
          return [422, { error: 'This repository already has an apm.yml.' }];
        const problem = await options.starter.findProblem();
        if (problem) return [422, { error: problem }];
        const from = [source, target, skills, base?.repository === source.id] as const;
        if (!body) return [200, await options.starter.list(...from)];
        const { parts, agents } = body;
        const plan = await starts.prepare(
          source,
          target,
          await options.starter.rehearse(...from, { parts, agents }),
        );
        if ('problem' in plan) return [422, { error: plan.problem, output: plan.output }];
        return [200, plan];
      });
    }

    // Rehearses how to bring a repository closer to the base.
    const renewal = /^\/api\/base\/projects\/([^/]+)\/update$/.exec(request.url ?? '');
    if (renewal) {
      if (!hasToken(request, token)) return json(401, { error: 'Missing session key' });
      if (request.method !== 'POST') return json(405, { error: 'Method not allowed' });
      const parts = (await readBody(request))?.parts;
      if (!Array.isArray(parts)) return json(400, { error: 'Invalid request' });
      return reply(false, async () => {
        const { repositories, base } = last ?? (await report());
        const source = repositories.find(({ id }) => id === base?.repository);
        const isCompared = base?.projects.some((one) => one.repository === renewal[1]);
        const target = repositories.find(({ id }) => id === renewal[1]);
        if (!source || !target || !isCompared) return [404, { error: 'Not found' }];
        const problem = await options.starter.findProblem();
        if (problem) return [422, { error: problem }];
        const plan = await starts.prepare(
          source,
          target,
          await options.starter.rehearseUpdate(source, target, parts),
        );
        if ('problem' in plan) return [422, { error: plan.problem, output: plan.output }];
        return [200, plan];
      });
    }

    // The id stands for the plan that was on screen.
    const run = /^\/api\/starts\/([^/]+)$/.exec(request.url ?? '');
    if (run?.[1]) {
      if (!hasToken(request, token)) return json(401, { error: 'Missing session key' });
      if (request.method !== 'POST') return json(405, { error: 'Method not allowed' });
      if (changing) return json(409, { error: BUSY });
      changing = true;
      try {
        const problem = await starts.findProblem(run[1]);
        if (problem) return json(409, { error: problem });
        await stream(starts.run());
      } catch (error) {
        console.error(error);
        if (response.headersSent) response.destroy();
        else json(500, { error: 'It failed. See the terminal for details.' });
      } finally {
        changing = false;
        running = undefined;
        last = undefined;
      }
      return;
    }

    if (request.method !== 'GET') return json(405, { error: 'Method not allowed' });

    if (request.url === '/api/scan') {
      if (!hasToken(request, token)) return json(401, { error: 'Missing session key' });
      try {
        return json(200, await report());
      } catch (error) {
        console.error(error);
        return json(500, { error: 'The scan failed. See the terminal for details.' });
      }
    }

    // The id is only compared with those of the last scan: nothing sent reaches the disk.
    if (request.url?.startsWith('/api/skills/')) {
      if (!hasToken(request, token)) return json(401, { error: 'Missing session key' });
      const id = request.url.slice('/api/skills/'.length);
      try {
        const { skills, availableSkills } = last ?? (await report());
        const skill = [...skills, ...availableSkills].find((one) => one.id === id);
        const document = skill && (await readSkillDocument(skill.realPath));
        if (!document) return json(404, { error: 'Not found' });
        return json(200, document);
      } catch (error) {
        console.error(error);
        return json(500, {
          error: 'The skill could not be read. See the terminal for details.',
        });
      }
    }

    // Only files loaded at startup are served: a request never reaches the disk.
    const asset = assets.get(request.url ?? '');
    if (!asset) return json(404, { error: 'Not found' });
    send(200, asset.type, asset.body);
  }

  const server = createServer(handle);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject).listen(0, '127.0.0.1', resolve);
  });
  const { address, port } = server.address() as AddressInfo;

  return {
    // In the fragment, the key is never sent in a request line or a referrer.
    url: `http://127.0.0.1:${port}/#${token}`,
    address,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

/** Refuses other host names (DNS rebinding) and pages from other origins. */
function isLocal({ headers, socket }: IncomingMessage): boolean {
  const { host, origin } = headers;
  const port = socket.localPort;
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return false;
  return origin === undefined || origin === `http://${host}`;
}

function hasToken({ headers }: IncomingMessage, token: string): boolean {
  const sent = Buffer.from(String(headers['x-harnessia-token'] ?? ''));
  return sent.length === token.length && timingSafeEqual(sent, Buffer.from(token));
}

async function loadAssets(dir: string): Promise<Map<string, Asset>> {
  const assets = new Map<string, Asset>();
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    const url = `/${relative(dir, file).split(sep).join('/')}`;
    const type = TYPES[extname(file)] ?? 'application/octet-stream';
    assets.set(url, { type, body: await readFile(file) });
  }
  const index = assets.get('/index.html');
  if (index) assets.set('/', index);
  return assets;
}
