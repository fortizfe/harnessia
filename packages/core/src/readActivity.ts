import { type GitOptions, runGit } from './runGit';

const WEEKS = 52;
const WEEK = 7 * 24 * 3600;

/** Commits of the current branch in each of the last 52 weeks, oldest first. */
export async function readActivity(git: GitOptions): Promise<number[]> {
  const now = Math.floor(Date.now() / 1000);
  const args = ['rev-list', `--max-age=${now - WEEKS * WEEK}`, '--timestamp', 'HEAD'];
  const activity = Array<number>(WEEKS).fill(0);
  // Every line is `seconds hash`.
  for (const line of (await runGit(args, git)).split('\n').filter(Boolean)) {
    const weeksAgo = Math.floor((now - Number(line.split(' ')[0])) / WEEK);
    // A clock ahead of ours is not a commit from the future.
    const week = WEEKS - 1 - Math.max(0, weeksAgo);
    if (week >= 0) activity[week] = (activity[week] ?? 0) + 1;
  }
  return activity;
}
