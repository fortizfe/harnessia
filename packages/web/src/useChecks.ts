import type { RemoteCheck, Repository } from '@harnessia/core';
import { useState } from 'react';
import { keyHeader, UNREACHABLE } from './api';
import { describeCheck } from './describeCheck';

/** Repositories asked at once by "Check all". */
const PARALLEL = 4;

export type Check =
  | { pending: 'waiting' | 'checking' }
  | { result?: RemoteCheck; error?: string; at: string };

export type Checks = ReturnType<typeof useChecks>;

/** A result only holds while the branch and commit it compared are the same. */
const stateOf = ({ state }: Repository) => `${state?.branch} ${state?.commit?.id}`;

/** The checks asked for on this page. They are lost when it closes. */
export function useChecks() {
  const [checks, setChecks] = useState(new Map<string, Check>());
  const [announcement, setAnnouncement] = useState('');
  const [all, setAll] = useState(false);

  const set = (id: string, check: Check) =>
    setChecks((old) => new Map(old).set(id, check));

  async function ask(repository: Repository): Promise<string> {
    const { id } = repository;
    const at = stateOf(repository);
    set(id, { pending: 'checking' });
    let check: { result?: RemoteCheck; error?: string };
    try {
      const response = await fetch(`/api/repositories/${id}/check`, {
        method: 'POST',
        headers: keyHeader(),
      });
      check = response.ok
        ? { result: (await response.json()) as RemoteCheck }
        : { error: 'The check failed. Refresh, or see your terminal.' };
    } catch {
      check = { error: UNREACHABLE };
    }
    set(id, { ...check, at });
    return check.result ? describeCheck(check.result.status) : (check.error ?? '');
  }

  const busy = (id: string) => 'pending' in (checks.get(id) ?? {});

  return {
    /** What to show for a repository, if anything still holds. */
    checkOf(repository: Repository) {
      const check = checks.get(repository.id);
      if (!check || 'pending' in check) return check;
      return check.at === stateOf(repository) ? check : undefined;
    },
    announcement,
    checkingAll: all,
    async check(repository: Repository) {
      if (busy(repository.id)) return;
      setAnnouncement('');
      const label = await ask(repository);
      setAnnouncement(`${repository.name}: ${label}`);
    },
    async checkAll(repositories: Repository[]) {
      if (all) return;
      setAll(true);
      const queue = repositories.filter((repository) => !busy(repository.id));
      const total = queue.length;
      let done = 0;
      setAnnouncement(`0 of ${total} checked`);
      for (const { id } of queue) set(id, { pending: 'waiting' });
      const work = async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
          await ask(next);
          done += 1;
          setAnnouncement(`${done} of ${total} checked`);
        }
      };
      await Promise.all(Array.from({ length: PARALLEL }, work));
      setAll(false);
    },
  };
}
