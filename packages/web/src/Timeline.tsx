import { useCallback, useRef, useState } from 'react';
import { ageInDays } from './ageInDays';
import { formatAge } from './formatAge';
import { DOT, placeDots, ZONES, zoneOf } from './placeDots';
import { StatusDot } from './StatusDot';
import { Tooltip } from './Tooltip';
import type { Check } from './useChecks';
import { useWidth } from './useWidth';

export interface TimelineItem {
  id: string;
  name: string;
  /** When it last changed. */
  date: string;
  href: string;
  /** What else to say about it. */
  facts?: string[];
  check?: Check;
  modified?: boolean;
  isOpen?: boolean;
  isDimmed?: boolean;
}

interface Props {
  items: TimelineItem[];
  now: string;
  /** With it, the zones are buttons. */
  onZone?: (zone: number) => void;
  /** The zone chosen, if any. */
  zone?: number;
}

/** What changed lately and what did not. The same is always in a list next to it. */
export function Timeline({ items, now, zone, onZone }: Props) {
  const plot = useRef<HTMLDivElement>(null);
  const width = useWidth(plot);
  const [pointed, setPointed] = useState<string>();
  const close = useCallback(() => setPointed(undefined), []);

  const ages = items.map(({ date }) => ageInDays(date, now));
  const places = placeDots(ages, width);
  const top = Math.max(0, ...places.map(({ level }) => level));
  const dots = items.flatMap((item, i) => {
    const place = places[i];
    return place ? [{ ...item, ...place }] : [];
  });
  const about = dots.find(({ id }) => id === pointed);

  return (
    <div className="timeline">
      {/* A shortcut for the pointer: the list has the same links, with room for a finger. */}
      <div
        ref={plot}
        className="plot"
        aria-hidden="true"
        style={{ height: (top + 1) * DOT + 12 }}
      >
        {width > 0 &&
          dots.map(({ id, href, x, level, check, modified, isOpen, isDimmed }) => (
            <a
              key={id}
              className="place"
              href={href}
              tabIndex={-1}
              data-current={isOpen || undefined}
              data-dimmed={isDimmed || undefined}
              style={{ transform: `translate(${x - DOT / 2}px, ${-level * DOT}px)` }}
              onPointerEnter={() => setPointed(id)}
              onPointerLeave={close}
            >
              <StatusDot check={check} modified={modified} />
            </a>
          ))}
        {about && (
          <Tooltip
            x={`${about.x}px`}
            y={`${(about.level + 1) * DOT + 12}px`}
            onClose={close}
          >
            <strong>{about.name}</strong>
            {[formatAge(about.date, now), ...(about.facts ?? [])].join(' · ')}
          </Tooltip>
        )}
      </div>
      <div className="zones">
        {ZONES.map(({ name }, i) => {
          const label = (
            <>
              <b>{ages.filter((age) => zoneOf(age) === i).length}</b> {name}
            </>
          );
          return onZone ? (
            <button
              key={name}
              type="button"
              aria-pressed={zone === i}
              onClick={() => onZone(i)}
            >
              {label}
            </button>
          ) : (
            <p key={name}>{label}</p>
          );
        })}
      </div>
    </div>
  );
}
