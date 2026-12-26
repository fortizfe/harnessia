import type { Override } from '@harnessia/core';
import { keyHeader, UNREACHABLE } from './api';

/** Reads the entry of a skill in a repository or, with a change, writes it. */
export async function changeOverride(
  repository: string,
  skill: string,
  change?: { value: string | null; seen: string },
): Promise<Override | { error: string }> {
  try {
    const url = `/api/repositories/${repository}/skills/${skill}/override`;
    const response = await fetch(url, {
      method: change ? 'PUT' : 'GET',
      headers: { ...keyHeader(), 'Content-Type': 'application/json' },
      body: change && JSON.stringify(change),
    });
    // With an error, the body is `{ error }`.
    return await response.json();
  } catch {
    return { error: UNREACHABLE };
  }
}
