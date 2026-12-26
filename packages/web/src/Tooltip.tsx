import { type ReactNode, useEffect } from 'react';

interface Props {
  /** The point it is about, as CSS lengths from the bottom left of its container. */
  x: string;
  y: string;
  onClose: () => void;
  children: ReactNode;
}

/** Repeats, next to the pointer, something that is also written elsewhere. */
export function Tooltip({ x, y, onClose, children }: Props) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    // Never beyond the sides of its container.
    <div
      className="tooltip"
      style={{ left: `clamp(6rem, ${x}, 100% - 6rem)`, bottom: y }}
    >
      {children}
    </div>
  );
}
