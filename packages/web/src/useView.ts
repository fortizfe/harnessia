import { useEffect, useState } from 'react';

const read = () => window.location.hash.split('/').slice(1).join('/');

/**
 * What the address asks for: an empty string for the repositories, `repo/<id>` with one of
 * them open, `skills`, `team`, or the id of a skill. `onLeave` runs while the view being left is
 * still on screen.
 */
export function useView(onLeave: (from: string) => void) {
  // Not read while rendering: the address changes a moment before its event.
  const [view, setView] = useState(read);

  useEffect(() => {
    let previous = read();
    const onChange = () => {
      onLeave(previous);
      previous = read();
      setView(previous);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  return view;
}
