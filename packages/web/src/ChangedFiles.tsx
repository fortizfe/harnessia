import type { FileChange, RepositoryState } from '@harnessia/core';

const LABELS: Record<FileChange['status'], string> = {
  modified: 'Modified',
  new: 'New',
  deleted: 'Deleted',
  conflicted: 'In conflict',
};

export function ChangedFiles({ total, files }: NonNullable<RepositoryState['changes']>) {
  return (
    <>
      <ul className="files" aria-label="Changed files">
        {files.map(({ path, status }) => (
          // A file taken out of git but kept on the disk is in the list twice.
          <li key={`${status} ${path}`}>
            <span>{LABELS[status]}</span> <code>{path}</code>
          </li>
        ))}
      </ul>
      {total > files.length && <p className="count">{total - files.length} more</p>}
    </>
  );
}
