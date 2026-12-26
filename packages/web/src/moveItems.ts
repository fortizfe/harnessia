import { flushSync } from 'react-dom';

/**
 * Applies a change to a list and moves its items from where they are seen now, so that
 * another change halfway does not make them jump.
 */
export function moveItems(list: HTMLElement | null, change: () => void) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Tests run without animations.
  if (still || !list?.getAnimations) {
    change();
    return;
  }
  const before = new Map([...list.children].map((i) => [i, i.getBoundingClientRect()]));
  for (const item of list.children) {
    for (const animation of item.getAnimations()) animation.cancel();
  }
  flushSync(change);
  for (const item of list.children) {
    const from = before.get(item);
    const to = item.getBoundingClientRect();
    if (to.top > window.innerHeight && (!from || from.top > window.innerHeight)) continue;
    const start = from
      ? { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }
      : { opacity: 0 };
    // As `--move` in the styles.
    item.animate([start, {}], { duration: 420, easing: 'cubic-bezier(.22, 1, .36, 1)' });
  }
}
