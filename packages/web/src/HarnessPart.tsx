import { type ReactNode, useId } from 'react';

interface Props {
  title: string;
  empty: string;
  /** What each item is, in singular. */
  unit: string;
  items: { key: string; name: string; note: string }[];
  children?: ReactNode;
}

export function HarnessPart({ title, empty, unit, items, children }: Props) {
  const id = useId();

  return (
    <section aria-labelledby={id}>
      <h4 id={id}>{title}</h4>
      {(items.length === 0 || children) && (
        <p className="count">
          {items.length === 0 && `${empty} `}
          {children}
        </p>
      )}
      {items.length > 0 && (
        <details>
          <summary>
            {items.length} {items.length === 1 ? unit : `${unit}s`}
          </summary>
          <ul className="skills" aria-labelledby={id}>
            {items.map(({ key, name, note }) => (
              <li key={key}>
                {name}
                <span className="note">{note}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
