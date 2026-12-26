import { sum } from '@harnessia/core/sum';
import { describeCommits } from './describeCommits';

const HEIGHT = 30;

/** The rhythm of a repository, on its own scale, and how many commits it is. */
export function Sparkline({ activity }: { activity: number[] }) {
  const top = Math.max(1, ...activity);

  return (
    <span className="spark">
      <svg
        viewBox={`0 0 ${activity.length * 2} ${HEIGHT}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {activity.map((count, week) => {
          const height = (count / top) * HEIGHT;
          return (
            <rect
              key={week}
              x={week * 2}
              y={HEIGHT - height}
              width={1.6}
              height={height}
            />
          );
        })}
      </svg>
      {describeCommits(sum(activity))}
    </span>
  );
}
