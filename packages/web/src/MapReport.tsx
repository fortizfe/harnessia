import { describeSummary } from './describeSummary';
import { MapTable } from './MapTable';
import type { TeamReport } from './toReport';

const formatDate = (date: string) =>
  `${new Date(date).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' })} UTC`;

/** The map as a page of its own, for who does not have Harnessia. */
export function MapReport({ report }: { report: TeamReport }) {
  const { base, summary, scannedAt, repositories } = report;
  return (
    <main>
      <h1>Who follows {base.name}</h1>
      <p>
        Scanned on <time dateTime={scannedAt}>{formatDate(scannedAt)}</time>.
        {base.commit && (
          <>
            {' '}
            Compared with the commit <code>{base.commit.id}</code> of the base, from{' '}
            <time dateTime={base.commit.date}>{formatDate(base.commit.date)}</time>.
          </>
        )}
      </p>
      {base.unpublished && (
        <p>
          This may not be the version of the base that the team has. {base.unpublished}
        </p>
      )}
      <h2 id="map">{describeSummary(summary)}</h2>
      <p>
        Here are all the repositories of the map.
        {summary.excluded > 0 && ` Left out of it: ${summary.excluded}.`}
      </p>
      {repositories.length > 0 && <MapTable rows={repositories} />}
    </main>
  );
}
