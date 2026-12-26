export function FilterSelect(props: {
  label: string;
  /** Text of each value. */
  options: Record<string, string>;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="filter">
      {props.label}
      <select
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      >
        <option value="">All</option>
        {Object.entries(props.options).map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
