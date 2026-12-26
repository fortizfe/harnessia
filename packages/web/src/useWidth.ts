import { type RefObject, useLayoutEffect, useState } from 'react';

/** The width of an element, or the last one it had if it is hidden. */
export function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setWidth((old) => element.clientWidth || old);
    measure();
    // Tests run without it.
    if (!window.ResizeObserver) return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);

  return width;
}
