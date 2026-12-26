import { useState } from 'react';
import { Modal } from './Modal';
import { toHtml } from './toHtml';
import type { TeamReport } from './toReport';

const FORMATS = {
  html: { type: 'text/html', write: toHtml },
  json: {
    type: 'application/json',
    write: (report: TeamReport) => `${JSON.stringify(report, null, 2)}\n`,
  },
};

interface Props {
  report: TeamReport;
  /** Whether the map on screen has only some of the repositories. */
  isFiltered: boolean;
  onClose: () => void;
}

/** Says what a report has before it is downloaded. */
export function ExportDialog({ report, isFiltered, onClose }: Props) {
  const [status, setStatus] = useState('');
  const { repositories, excluded } = report.summary;

  function download(format: keyof typeof FORMATS) {
    try {
      const { type, write } = FORMATS[format];
      const url = URL.createObjectURL(new Blob([write(report)], { type }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `team-base-${report.scannedAt.slice(0, 10)}.${format}`;
      link.click();
      // The browser may still be reading it.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setStatus(`${link.download} is in your downloads`);
    } catch (error) {
      console.error(error);
      setStatus('The report could not be created. Try again.');
    }
  }

  return (
    <Modal
      title="Export the map"
      phase="choose"
      isBusy={false}
      onClose={onClose}
      actions={(close) => (
        <>
          <button type="button" className="toggle" onClick={close}>
            Close
          </button>
          <button type="button" onClick={() => download('json')}>
            Download JSON
          </button>
          <button type="button" onClick={() => download('html')}>
            Download HTML
          </button>
        </>
      )}
    >
      <p>Whoever has the file can read:</p>
      <ul>
        <li>The name of the base, its commit and the date of the scan.</li>
        <li>
          The names of {repositories === 1 ? 'the repository' : `the ${repositories}`} of
          the map{isFiltered && ', not only of those that differ'}.
        </li>
        <li>
          The names of the parts of the base, and how each one is in each repository, with
          the files that were changed by hand.
        </li>
        {excluded > 0 && (
          <li>How many repositories are left out ({excluded}), but not their names.</li>
        )}
      </ul>
      <p>
        It does not have the folders of this computer, your user or any address. Nothing
        is sent: the file is created here.
      </p>
      <p role="status" aria-label="Export" className="check">
        {status}
      </p>
    </Modal>
  );
}
