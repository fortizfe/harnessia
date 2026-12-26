import { useCallback, useState } from 'react';
import { describeCommits } from './describeCommits';
import { formatDay } from './formatDay';
import { sum } from './sum';
import { Tooltip } from './Tooltip';

const WEEK = 7 * 864e5;

/** Commits of each week, oldest first and ending at `now`. */
export function ActivityChart({ activity, now }: { activity: number[]; now: string }) {
  const [pointed, setPointed] = useState<number>();
  const close = useCallback(() => setPointed(undefined), []);

  const total = sum(activity);
  if (total === 0) return <p className="count">No commits in the last year</p>;

  const last = activity.length - 1;
  const busiest = Math.max(...activity);
  const top = roundUp(busiest);
  const week = pointed ?? last;
  const count = describeCommits(activity[week] ?? 0);
  const startOf = (index: number) =>
    formatDay(new Date(Date.parse(now) - (last + 1 - index) * WEEK).toISOString());

  return (
    <div className="activity">
      <p className="count">
        {describeCommits(total)} in the last year, {busiest} in the busiest week
      </p>
      <div className="weeks">
        {activity.map((commits, index) => (
          <div key={index} className="week" data-pointed={index === pointed || undefined}>
            <span style={{ transform: `translateY(${100 - (commits / top) * 100}%)` }} />
          </div>
        ))}
        <span className="scale">{top}</span>
        <input
          type="range"
          aria-label="Commits per week"
          aria-valuetext={`${count}, week of ${startOf(week)}`}
          max={last}
          value={week}
          onChange={({ target }) => setPointed(Number(target.value))}
          onFocus={() => setPointed(week)}
          onBlur={close}
          onPointerMove={({ clientX, currentTarget }) => {
            const { left, width } = currentTarget.getBoundingClientRect();
            const index = Math.floor(((clientX - left) / width) * activity.length);
            setPointed(Math.min(last, Math.max(0, index)));
          }}
          onPointerLeave={close}
        />
        {pointed !== undefined && (
          <Tooltip
            x={`${((pointed + 0.5) / activity.length) * 100}%`}
            y="calc(100% + 0.5rem)"
            onClose={close}
          >
            <strong>{count}</strong>Week of {startOf(pointed)}
          </Tooltip>
        )}
      </div>
      <div className="axis" aria-hidden="true">
        <span>1 year ago</span>
        <span>6 months ago</span>
        <span>Now</span>
      </div>
      <details>
        <summary>Commits as a table</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Week of</th>
              <th scope="col">Commits</th>
            </tr>
          </thead>
          <tbody>
            {activity
              .flatMap((commits, index) => (commits ? [{ commits, index }] : []))
              .reverse()
              .map(({ commits, index }) => (
                <tr key={index}>
                  <td>{startOf(index)}</td>
                  <td>{commits}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

/** The next 5, 10, 20, 50, 100… so that the scale is easy to read. */
function roundUp(value: number): number {
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 5, 10].find((times) => times * power >= value) ?? 10;
  return Math.max(5, step * power);
}
