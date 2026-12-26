export function HomeSkeleton() {
  return (
    <div role="status">
      <span className="visually-hidden">Loading repositories…</span>
      <div className="explorer" aria-hidden="true">
        <ul className="rows">
          <li className="row" />
          <li className="row" />
          <li className="row" />
        </ul>
        <div className="panel" />
      </div>
    </div>
  );
}
