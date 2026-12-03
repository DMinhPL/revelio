import type { Option } from './types';

export function Field({
  label,
  children,
  className,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
  hint?: string;
}) {
  return (
    <label className={`field ${className ?? ''}`}>
      <span className="field__label">{label}</span>
      {children}
      {hint && <span className="field__hint text-[11px] font-normal text-ink-2/60">{hint}</span>}
    </label>
  );
}

export function Select({
  name,
  options,
  defaultValue,
  placeholder,
  required,
  className,
  groupBy,
}: {
  name: string;
  options: Option[];
  defaultValue?: string | number | null;
  placeholder?: string;
  required?: boolean;
  className?: string;
  groupBy?: (o: Option) => string;
}) {
  const dv = defaultValue === null || defaultValue === undefined ? '' : String(defaultValue);
  if (groupBy) {
    const groups = new Map<string, Option[]>();
    for (const o of options) {
      const g = groupBy(o);
      (groups.get(g) ?? groups.set(g, []).get(g)!).push(o);
    }
    return (
      <select
        name={name}
        defaultValue={dv}
        required={required}
        className={`select select--grouped input ${className ?? ''}`}
      >
        <option value="">{placeholder ?? '—'}</option>
        {[...groups].map(([g, opts]) => (
          <optgroup key={g} label={g}>
            {opts.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    );
  }
  return (
    <select
      name={name}
      defaultValue={dv}
      required={required}
      className={`select input ${className ?? ''}`}
    >
      <option value="">{placeholder ?? '—'}</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function EnumSelect({
  name,
  values,
  labels,
  defaultValue,
  className,
}: {
  name: string;
  values: readonly string[];
  labels?: Record<string, string>;
  defaultValue?: string | null;
  className?: string;
}) {
  return (
    <select
      name={name}
      defaultValue={defaultValue ?? values[0]}
      className={`enum-select input ${className ?? ''}`}
    >
      {values.map((v) => (
        <option key={v} value={v}>
          {labels?.[v] ?? v}
        </option>
      ))}
    </select>
  );
}
