import { useEffect, useState } from 'react';

const read = () => window.location.hash.slice(1).split('/')[1] ?? '';

/**
 * The skill whose detail the address asks for, or an empty string for the list.
 * `onLeaveList` runs while the list is still on screen.
 */
export function useSkillId(onLeaveList: () => void) {
  // Not read while rendering: the address changes a moment before its event.
  const [id, setId] = useState(read);

  useEffect(() => {
    let previous = read();
    const onChange = () => {
      if (!previous) onLeaveList();
      previous = read();
      setId(previous);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  return id;
}
