import { useSyncExternalStore } from 'react';

const read = () => window.location.hash.slice(1).split('/')[1] ?? '';

/**
 * The skill whose detail the address asks for, or an empty string for the list.
 * `onLeaveList` runs while the list is still on screen.
 */
export function useSkillId(onLeaveList: () => void) {
  return useSyncExternalStore((notify) => {
    let previous = read();
    const onChange = () => {
      if (!previous) onLeaveList();
      previous = read();
      notify();
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, read);
}
