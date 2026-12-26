import type { Origin } from '@harnessia/core';
import type { CSSProperties } from 'react';

interface Props {
  name: string;
  count: number;
  /** All the skills, for the length of the bar on narrow screens. */
  total: number;
  /** Height in pixels. */
  size: number;
  kind?: Origin['kind'];
  isChosen: boolean;
  onChoose: () => void;
}

export function FlowNode(props: Props) {
  const { name, count, total, size, kind, isChosen, onChoose } = props;
  const style = { '--size': `${size}px`, '--share': count / total } as CSSProperties;

  return (
    <button
      type="button"
      className="node"
      data-kind={kind}
      aria-pressed={isChosen}
      style={style}
      onClick={onChoose}
    >
      <b>{count}</b> <span>{name}</span>
    </button>
  );
}
