export function Skeleton() {
  return (
    <div role="status">
      <span className="visually-hidden">Loading skills…</span>
      <ul className="grid" aria-hidden="true">
        <li className="card skeleton" />
        <li className="card skeleton" />
        <li className="card skeleton" />
      </ul>
    </div>
  );
}
