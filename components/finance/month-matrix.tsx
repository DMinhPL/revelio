import clsx from 'clsx';
import { MONTHS } from '@/core/domain/dates';
import { formatVnd } from '@/core/domain/format';

export type MatrixRow = {
  key: string | number;
  label: React.ReactNode;
  cells: Record<number, bigint>;
  indent?: boolean;
  strong?: boolean;
};

/** Rows × Jan…Dec with row totals and a column-total row (sheet-style tables). */
export function MonthMatrix({
  rows,
  totalLabel = 'Total',
  extraCol,
  cellHref,
  className,
}: {
  rows: MatrixRow[];
  totalLabel?: string;
  extraCol?: { title: string; values: Record<string | number, React.ReactNode> };
  cellHref?: (rowKey: string | number, month: number) => string | undefined;
  className?: string;
}) {
  const colTotals: Record<number, bigint> = {};
  let grand = 0n;
  for (const r of rows) {
    if (r.indent) continue; // indented rows are breakdowns of the row above
    for (let m = 1; m <= 12; m++) {
      const v = r.cells[m] ?? 0n;
      colTotals[m] = (colTotals[m] ?? 0n) + v;
      grand += v;
    }
  }
  const fmt = (v: bigint | undefined) => (v ? formatVnd(v, { symbol: false }) : '');
  return (
    <div className={clsx('month-matrix overflow-x-auto', className)}>
      <table className="month-matrix__table tbl text-[13px]">
        <thead>
          <tr>
            <th className="month-matrix__label-head min-w-[160px]"></th>
            {MONTHS.map((m) => (
              <th key={m} className="month-matrix__month-head r">
                {m}
              </th>
            ))}
            <th className="month-matrix__year-head r">Year</th>
            {extraCol && <th className="month-matrix__extra-head r">{extraCol.title}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const total = Object.values(r.cells).reduce((s, v) => s + v, 0n);
            return (
              <tr
                key={r.key}
                className={clsx(
                  'month-matrix__row',
                  r.indent && 'month-matrix__row--indent',
                  r.strong && 'month-matrix__row--strong font-semibold',
                )}
              >
                <td
                  className={
                    r.indent
                      ? 'month-matrix__label pl-7 text-ink-2/80'
                      : 'month-matrix__label font-medium'
                  }
                >
                  {r.label}
                </td>
                {Array.from({ length: 12 }, (_, i) => {
                  const href = cellHref?.(r.key, i + 1);
                  const text = fmt(r.cells[i + 1]);
                  return (
                    <td key={i} className="month-matrix__cell r num">
                      {href && text ? (
                        <a
                          className="month-matrix__cell-link hover:text-primary hover:underline"
                          href={href}
                        >
                          {text}
                        </a>
                      ) : (
                        text
                      )}
                    </td>
                  );
                })}
                <td className="month-matrix__row-total r num font-semibold">{fmt(total)}</td>
                {extraCol && (
                  <td className="month-matrix__extra r num">{extraCol.values[r.key]}</td>
                )}
              </tr>
            );
          })}
          <tr className="month-matrix__total-row total">
            <td className="month-matrix__label">{totalLabel}</td>
            {Array.from({ length: 12 }, (_, i) => (
              <td key={i} className="month-matrix__col-total r num">
                {fmt(colTotals[i + 1])}
              </td>
            ))}
            <td className="month-matrix__grand-total r num">{fmt(grand)}</td>
            {extraCol && <td />}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** Group flat (key, month, amount) rows into matrix rows. */
export function toMatrix<T extends { month: number }>(
  data: T[],
  key: (t: T) => string | number,
  label: (t: T) => React.ReactNode,
  value: (t: T) => bigint,
): MatrixRow[] {
  const map = new Map<string | number, MatrixRow>();
  for (const d of data) {
    const k = key(d);
    const row = map.get(k) ?? map.set(k, { key: k, label: label(d), cells: {} }).get(k)!;
    row.cells[d.month] = (row.cells[d.month] ?? 0n) + value(d);
  }
  return [...map.values()];
}
