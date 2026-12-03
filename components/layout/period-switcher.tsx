import Link from 'next/link';
import clsx from 'clsx';
import { MONTHS, monthParam, shiftMonth } from '@/core/domain/dates';

type Params = Record<string, string | undefined>;

function href(base: string, params: Params, patch: Params) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...params, ...patch })) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

/** Jan … Dec tabs plus ‹ › year arrows. State lives in ?month=YYYY-MM. */
export function MonthSwitcher({
  base,
  year,
  month,
  params = {},
}: {
  base: string;
  year: number;
  month: number;
  params?: Params;
}) {
  const prev = shiftMonth(year, month, -1);
  const next = shiftMonth(year, month, 1);
  return (
    <div className="month-switcher flex flex-wrap items-center gap-1">
      <Link
        className="month-switcher__prev btn btn-ghost btn-sm"
        href={href(base, params, { month: monthParam(prev.year, prev.month) })}
        aria-label="Previous month"
      >
        ‹
      </Link>
      <span className="month-switcher__year px-2 text-[14px] font-semibold text-heading">
        {year}
      </span>
      {MONTHS.map((m, i) => (
        <Link
          key={m}
          href={href(base, params, { month: monthParam(year, i + 1) })}
          className={clsx(
            'month-switcher__month rounded-md px-2 py-1 text-[13px] font-medium',
            i + 1 === month
              ? 'month-switcher__month--active bg-app text-white'
              : 'text-ink-2/70 hover:bg-surface-muted',
          )}
        >
          {m}
        </Link>
      ))}
      <Link
        className="month-switcher__next btn btn-ghost btn-sm"
        href={href(base, params, { month: monthParam(next.year, next.month) })}
        aria-label="Next month"
      >
        ›
      </Link>
    </div>
  );
}

export function YearSwitcher({
  base,
  year,
  params = {},
}: {
  base: string;
  year: number;
  params?: Params;
}) {
  return (
    <div className="year-switcher flex items-center gap-1">
      <Link
        className="year-switcher__prev btn btn-ghost btn-sm"
        href={href(base, params, { year: String(year - 1) })}
        aria-label="Previous year"
      >
        ‹
      </Link>
      <span className="year-switcher__year px-2 text-[15px] font-semibold text-heading">
        {year}
      </span>
      <Link
        className="year-switcher__next btn btn-ghost btn-sm"
        href={href(base, params, { year: String(year + 1) })}
        aria-label="Next year"
      >
        ›
      </Link>
    </div>
  );
}
