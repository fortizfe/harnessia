import type { SearchFolder } from '@harnessia/core';
import { type FormEvent, useRef, useState } from 'react';

export function FolderEditor(props: {
  folders: SearchFolder[];
  onChange: (method: 'POST' | 'DELETE', path: string) => Promise<string | undefined>;
}) {
  const [path, setPath] = useState('');
  const [error, setError] = useState<string>();
  const [done, setDone] = useState('');
  const saving = useRef(false);
  const title = useRef<HTMLElement>(null);
  const field = useRef<HTMLInputElement>(null);

  async function change(method: 'POST' | 'DELETE', folder: string) {
    if (saving.current) return;
    saving.current = true;
    setDone('');
    setError(undefined);
    const refused = await props.onChange(method, folder);
    saving.current = false;
    setError(refused);
    if (refused) {
      field.current?.focus();
      return;
    }
    setDone(method === 'POST' ? 'Folder added' : 'Folder removed');
    if (method === 'POST') setPath('');
    // The button is about to disappear, and the focus would go with it.
    else title.current?.focus();
  }

  const add = (event: FormEvent) => {
    event.preventDefault();
    change('POST', path);
  };

  return (
    <details className="folders">
      <summary ref={title}>Search folders ({props.folders.length})</summary>
      <p>Harnessia looks for projects in these folders and everything inside them.</p>
      <ul>
        {props.folders.map(({ path: folder, current, problem }) => (
          <li key={folder}>
            <span>
              <code>{folder}</code>
              {current && <span className="note">Current folder, always included</span>}
              {problem && <span className="problem">{problem}</span>}
            </span>
            {!current && (
              <button
                type="button"
                aria-label={`Remove ${folder}`}
                onClick={() => change('DELETE', folder)}
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      <form onSubmit={add}>
        <label htmlFor="folder">Add a folder</label>
        <input
          id="folder"
          ref={field}
          type="text"
          placeholder="~/code"
          autoCapitalize="off"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={error !== undefined}
          aria-describedby={error ? 'folder-error' : undefined}
          value={path}
          onChange={(event) => setPath(event.target.value)}
        />
        <button type="submit">Add</button>
      </form>
      {error && (
        <p id="folder-error" className="problem" role="alert">
          {error}
        </p>
      )}
      <p className="visually-hidden" role="status" aria-label="Changes to folders">
        {done}
      </p>
    </details>
  );
}
